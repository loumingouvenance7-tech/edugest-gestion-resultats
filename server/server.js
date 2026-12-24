import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { fileURLToPath } from 'node:url';
import db from './db.js';
import { registerAcademicReports } from './academic-reports.js';
import { registerPublicPrograms } from './public-programs.js';
import { registerClassCatalog } from './class-catalog.js';
import { registerManagement } from './management-reports.js';

dotenv.config({ path: fileURLToPath(new URL('./.env', import.meta.url)) });

const PORT = Number(process.env.PORT || 5000);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://127.0.0.1:5173';
const JWT_SECRET = process.env.JWT_SECRET || '';
const SESSION_TTL_SECONDS = Math.min(Math.max(Number(process.env.SESSION_TTL_SECONDS || 28800), 900), 28800);
if (JWT_SECRET.length < 48) throw new Error('JWT_SECRET doit contenir au moins 48 caractères. Consultez server/.env.example.');

const app = express();
const attempts = new Map();
const secureCookie = process.env.NODE_ENV === 'production';
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'DENY');
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.set('Cross-Origin-Opener-Policy', 'same-origin');
  res.set('Cross-Origin-Resource-Policy', 'same-origin');
  res.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store, private');
  if (secureCookie) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});
app.use(cors({ origin: CLIENT_ORIGIN, credentials: true, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'], allowedHeaders: ['Content-Type'] }));
app.use(express.json({ limit: '128kb', strict: true }));

function getCookie(req, name) {
  const value = (req.headers.cookie || '').split(';').map(part => part.trim()).find(part => part.startsWith(`${name}=`));
  if (!value) return '';
  try { return decodeURIComponent(value.slice(name.length + 1)); } catch { return ''; }
}

function setSessionCookie(res, token) {
  const parts = [`edugest_session=${encodeURIComponent(token)}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${SESSION_TTL_SECONDS}`];
  if (secureCookie) parts.push('Secure');
  res.set('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res) {
  res.set('Set-Cookie', `edugest_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secureCookie ? '; Secure' : ''}`);
}

function sourceIp(req) {
  const raw = req.socket.remoteAddress || '';
  return raw.startsWith('::ffff:') ? raw.slice(7) : raw;
}

function rateLimited(key, limit = 5, windowMs = 15 * 60 * 1000) {
  const now = Date.now();
  const recent = (attempts.get(key) || []).filter(time => time > now - windowMs);
  if (recent.length >= limit) { attempts.set(key, recent); return true; }
  recent.push(now);
  attempts.set(key, recent);
  if (attempts.size > 5000) {
    for (const [attemptKey, times] of attempts) if (!times.some(time => time > now - windowMs)) attempts.delete(attemptKey);
  }
  return false;
}

function requireSameOrigin(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('origin') !== CLIENT_ORIGIN) return res.status(403).json({ success: false, message: 'Origine de requête refusée.' });
  next();
}
app.use('/api', requireSameOrigin);

function fail(res, status, message) { return res.status(status).json({ success: false, message }); }
function validId(value) { return /^\d+$/.test(String(value)) && Number(value) > 0; }
function cleanText(value, max = 160) { return typeof value === 'string' ? value.trim().slice(0, max) : ''; }
function validEmail(value) { return typeof value === 'string' && value.length <= 190 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value); }

async function audit(req, action, entity, entityId = null, details = {}) {
  try {
    await db.execute('INSERT INTO audit_logs (actor_id, action, entity, entity_id, details_json, source_ip) VALUES (?, ?, ?, ?, ?, ?)', [
      req.user?.id ?? null, action, entity, entityId, JSON.stringify(details), sourceIp(req) || null,
    ]);
  } catch (error) {
    console.error('audit write failed:', error.code || 'database error');
  }
}

async function securityEvent(req, type, userId = null) {
  try {
    await db.execute('INSERT INTO security_events (user_id, event_type, source_ip, user_agent) VALUES (?, ?, ?, ?)', [
      userId, type, sourceIp(req) || null, cleanText(req.get('user-agent') || '', 255),
    ]);
  } catch (error) {
    console.error('security event write failed:', error.code || 'database error');
  }
}

async function authenticate(req, res, next) {
  const token = getCookie(req, 'edugest_session');
  if (!token) return fail(res, 401, 'Connectez-vous pour continuer.');
  try {
    const payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    const [rows] = await db.execute('SELECT id, full_name, email, role, active, must_change_password, session_version FROM users WHERE id = ? LIMIT 1', [payload.sub]);
    const user = rows[0];
    if (!user || !user.active || Number(user.session_version) !== Number(payload.sv)) { clearSessionCookie(res); return fail(res, 401, 'Cette session n’est plus active.'); }
    req.user = { id: Number(user.id), fullName: user.full_name, email: user.email, role: user.role, mustChangePassword: Boolean(user.must_change_password) };
    next();
  } catch {
    clearSessionCookie(res);
    return fail(res, 401, 'Session expirée. Reconnectez-vous.');
  }
}

function requireRole(...roles) {
  return (req, res, next) => roles.includes(req.user?.role) ? next() : fail(res, 403, 'Vous n’avez pas accès à cette fonction.');
}

async function belongsToCurriculum(classId,subjectId) {
  const [rows]=await db.execute('SELECT cs.subject_id FROM catalog_classes cc JOIN class_subjects cs ON cs.class_id=cc.class_id WHERE cc.class_id=? AND cs.subject_id=?',[classId,subjectId]);
  if(rows.length) return true;
  const [catalog]=await db.execute('SELECT class_id FROM catalog_classes WHERE class_id=?',[classId]);
  return !catalog.length;
}

async function hasAssignment(user, classId, subjectId) {
  if (user.role === 'admin') return true;
  if (user.role !== 'teacher') return false;
  const [rows] = await db.execute('SELECT id FROM teacher_assignments WHERE teacher_id=? AND class_id=? AND subject_id=? LIMIT 1', [user.id, classId, subjectId]);
  return rows.length > 0;
}

app.get('/', (_req, res) => res.json({ success: true, name: 'EduGest API', version: '1.0' }));
app.get('/api/health', async (_req, res) => {
  try {
    const [tables] = await db.query("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('users','classes','subjects','students','teacher_assignments','assessments','grades','app_settings','audit_logs','security_events','subject_programs','catalog_classes','class_subjects','class_subject_programs','schools','school_classes','enrollments','enrollment_payments','lesson_progress')");
    if (tables.length < 19) return fail(res, 503, 'La base est accessible, mais certaines tables EduGest sont absentes. Consultez server/schema.sql avant tout import.');
    return res.json({ success: true, status: 'ok' });
  } catch {
    return fail(res, 503, 'La base MySQL est inaccessible. Vérifiez XAMPP et la configuration de server/.env.');
  }
});

app.post('/api/auth/login', async (req, res) => {
  const email = cleanText(req.body?.email, 190).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const key = `login:${sourceIp(req) || 'unknown'}`;
  if (rateLimited(key)) {
    await securityEvent(req, 'login_throttled');
    res.set('Retry-After', '900');
    return fail(res, 429, 'Trop de tentatives. Réessayez dans quelques minutes.');
  }
  try {
    const [rows] = await db.execute('SELECT id, full_name, email, role, password_hash, active, must_change_password, session_version FROM users WHERE email=? LIMIT 1', [email]);
    const user = rows[0];
    const matches = user && user.active && password.length <= 72 ? await bcrypt.compare(password, user.password_hash) : false;
    if (!matches) {
      await securityEvent(req, 'login_failed', user?.id ?? null);
      return fail(res, 401, 'Adresse e-mail ou mot de passe incorrect.');
    }
    const token = jwt.sign({ sub: String(user.id), sv: Number(user.session_version) }, JWT_SECRET, { algorithm: 'HS256', expiresIn: SESSION_TTL_SECONDS });
    setSessionCookie(res, token);
    const currentUser = { id: Number(user.id), fullName: user.full_name, email: user.email, role: user.role, mustChangePassword: Boolean(user.must_change_password) };
    await securityEvent(req, 'login_success', user.id);
    req.user = currentUser;
    await audit(req, 'login', 'users', user.id);
    return res.json({ success: true, user: currentUser });
  } catch (error) {
    console.error('login failed:', error.code || 'database error');
    return fail(res, 503, 'Connexion indisponible. Vérifiez la base de données.');
  }
});

app.get('/api/auth/me', authenticate, (req, res) => res.json({ success: true, user: req.user }));
app.post('/api/auth/logout', authenticate, async (req, res) => {
  await securityEvent(req, 'logout', req.user.id);
  await db.execute('UPDATE users SET session_version=session_version+1 WHERE id=?', [req.user.id]);
  clearSessionCookie(res);
  return res.json({ success: true });
});

app.post('/api/auth/password', authenticate, async (req, res) => {
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  if (newPassword.length < 12 || newPassword.length > 72) return fail(res, 400, 'Choisissez un mot de passe de 12 à 72 caractères.');
  const [rows] = await db.execute('SELECT password_hash FROM users WHERE id=? LIMIT 1', [req.user.id]);
  if (!rows[0] || !await bcrypt.compare(currentPassword, rows[0].password_hash)) return fail(res, 400, 'Mot de passe actuel incorrect.');
  const hash = await bcrypt.hash(newPassword, 12);
  await db.execute('UPDATE users SET password_hash=?, must_change_password=0, session_version=session_version+1 WHERE id=?', [hash, req.user.id]);
  const [users] = await db.execute('SELECT session_version FROM users WHERE id=?', [req.user.id]);
  setSessionCookie(res, jwt.sign({ sub: String(req.user.id), sv: Number(users[0].session_version) }, JWT_SECRET, { algorithm: 'HS256', expiresIn: SESSION_TTL_SECONDS }));
  await audit(req, 'password_changed', 'users', req.user.id);
  return res.json({ success: true, message: 'Mot de passe modifié.' });
});

app.get('/api/dashboard', authenticate, requireRole('admin', 'teacher'), async (req, res) => {
  const [studentRows] = await db.execute('SELECT COUNT(*) AS total FROM students WHERE active=1');
  const [classRows] = await db.execute('SELECT COUNT(*) AS total FROM classes WHERE active=1');
  const [subjectRows] = await db.execute('SELECT COUNT(*) AS total FROM subjects WHERE active=1');
  const [teacherRows] = await db.execute("SELECT COUNT(*) AS total FROM users WHERE role='teacher' AND active=1");
  const [assessmentRows] = await db.execute('SELECT COUNT(*) AS total FROM assessments');
  const [scaleRows] = await db.execute("SELECT setting_value FROM app_settings WHERE setting_key='grading_scale'");
  return res.json({ success: true, data: { students: Number(studentRows[0].total), classes: Number(classRows[0].total), subjects: Number(subjectRows[0].total), teachers: Number(teacherRows[0].total), assessments: Number(assessmentRows[0].total), gradingScale: scaleRows[0]?.setting_value || null } });
});

app.get('/api/students', authenticate, async (req, res) => {
  const query = cleanText(req.query.q, 100);
  const classId = validId(req.query.classId) ? Number(req.query.classId) : null;
  const params = [];
  let sql = 'SELECT s.id,s.user_id AS userId,s.matricule,s.full_name,s.sex,s.email,s.phone,s.birth_date,s.class_id,c.name AS class_name,c.cycle,c.academic_year FROM students s JOIN classes c ON c.id=s.class_id WHERE s.active=1';
  if (req.user.role === 'teacher') {
    sql += ' AND EXISTS (SELECT 1 FROM teacher_assignments ta WHERE ta.teacher_id=? AND ta.class_id=s.class_id)'; params.push(req.user.id);
  } else if (req.user.role === 'student') {
    sql += ' AND s.user_id=?'; params.push(req.user.id);
  }
  if (classId) { sql += ' AND s.class_id=?'; params.push(classId); }
  if (query) { sql += ' AND (s.full_name LIKE ? OR s.matricule LIKE ?)'; params.push(`%${query}%`, `%${query}%`); }
  sql += ' ORDER BY c.name,s.full_name LIMIT 500';
  const [rows] = await db.execute(sql, params);
  return res.json({ success: true, data: rows });
});

app.post('/api/students', authenticate, requireRole('admin'), async (req, res) => {
  const fullName = cleanText(req.body?.fullName);
  const matricule = cleanText(req.body?.matricule, 50);
  const classId = Number(req.body?.classId);
  const email = cleanText(req.body?.email, 190).toLowerCase();
  const phone = cleanText(req.body?.phone, 40);
  const sex = req.body?.sex || null;
  const birthDate = req.body?.birthDate || null;
  if (!fullName || !matricule || !validId(classId)) return fail(res, 400, 'Nom, matricule et classe sont obligatoires.');
  if (email && !validEmail(email)) return fail(res, 400, 'Adresse e-mail invalide.');
  if (sex && !['F', 'M', 'X'].includes(sex)) return fail(res, 400, 'Valeur de sexe invalide.');
  if (birthDate && !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return fail(res, 400, 'Date de naissance invalide.');
  try {
    const [result] = await db.execute('INSERT INTO students (class_id,matricule,full_name,sex,email,phone,birth_date) VALUES (?,?,?,?,?,?,?)', [classId, matricule, fullName, sex, email || null, phone || null, birthDate || null]);
    await audit(req, 'create', 'students', result.insertId, { matricule });
    return res.status(201).json({ success: true, id: result.insertId });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return fail(res, 409, 'Ce matricule est déjà utilisé.');
    if (error.code === 'ER_NO_REFERENCED_ROW_2') return fail(res, 400, 'La classe sélectionnée est introuvable.');
    console.error('student create failed:', error.code || 'database error');
    return fail(res, 500, 'Impossible d’enregistrer cet étudiant.');
  }
});

app.put('/api/students/:id', authenticate, requireRole('admin'), async (req, res) => {
  if (!validId(req.params.id)) return fail(res, 400, 'Identifiant invalide.');
  const fullName = cleanText(req.body?.fullName);
  const matricule = cleanText(req.body?.matricule, 50);
  const classId = Number(req.body?.classId);
  const email = cleanText(req.body?.email, 190).toLowerCase();
  const sex = req.body?.sex || null;
  if (!fullName || !matricule || !validId(classId) || (email && !validEmail(email)) || (sex && !['F', 'M', 'X'].includes(sex))) return fail(res, 400, 'Vérifiez les champs obligatoires.');
  try {
    const [result] = await db.execute('UPDATE students SET class_id=?,matricule=?,full_name=?,sex=?,email=?,phone=?,birth_date=? WHERE id=? AND active=1', [classId, matricule, fullName, sex, email || null, cleanText(req.body?.phone, 40) || null, req.body?.birthDate || null, req.params.id]);
    if (!result.affectedRows) return fail(res, 404, 'Étudiant introuvable.');
    await audit(req, 'update', 'students', Number(req.params.id), { matricule });
    return res.json({ success: true });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return fail(res, 409, 'Ce matricule est déjà utilisé.');
    console.error('student update failed:', error.code || 'database error');
    return fail(res, 500, 'Impossible de modifier cet étudiant.');
  }
});

app.delete('/api/students/:id', authenticate, requireRole('admin'), async (req, res) => {
  if (!validId(req.params.id)) return fail(res, 400, 'Identifiant invalide.');
  const [result] = await db.execute('UPDATE students SET active=0 WHERE id=? AND active=1', [req.params.id]);
  if (!result.affectedRows) return fail(res, 404, 'Étudiant introuvable.');
  await audit(req, 'archive', 'students', Number(req.params.id));
  return res.json({ success: true });
});

app.post('/api/students/:id/account', authenticate, requireRole('admin'), async (req, res) => {
  if (!validId(req.params.id)) return fail(res, 400, 'Identifiant invalide.');
  const password = typeof req.body?.temporaryPassword === 'string' ? req.body.temporaryPassword : '';
  if (password.length < 14 || password.length > 72) return fail(res, 400, 'Mot de passe provisoire de 14 caractères minimum requis.');
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [students] = await connection.execute('SELECT id,user_id,email,full_name FROM students WHERE id=? AND active=1 FOR UPDATE', [req.params.id]);
    const student = students[0];
    if (!student) { await connection.rollback(); return fail(res, 404, 'Étudiant introuvable.'); }
    if (student.user_id) { await connection.rollback(); return fail(res, 409, 'Un compte est déjà lié à cet étudiant.'); }
    const email = cleanText(req.body?.email || student.email, 190).toLowerCase();
    if (!validEmail(email)) { await connection.rollback(); return fail(res, 400, 'Adresse e-mail valide requise pour créer un accès.'); }
    const [result] = await connection.execute('INSERT INTO users (full_name,email,password_hash,role,must_change_password) VALUES (?,?,?,\'student\',1)', [student.full_name, email, await bcrypt.hash(password, 12)]);
    await connection.execute('UPDATE students SET user_id=?,email=? WHERE id=?', [result.insertId, email, student.id]);
    await connection.commit();
    await audit(req, 'create_student_account', 'students', student.id);
    return res.status(201).json({ success: true, message: 'Compte étudiant créé. Le mot de passe provisoire doit être transmis par un canal sûr.' });
  } catch (error) {
    await connection.rollback();
    return fail(res, error.code === 'ER_DUP_ENTRY' ? 409 : 500, error.code === 'ER_DUP_ENTRY' ? 'Cette adresse e-mail possède déjà un compte.' : 'Impossible de créer le compte étudiant.');
  } finally { connection.release(); }
});

app.get('/api/classes', authenticate, async (req, res) => {
  let sql = 'SELECT DISTINCT c.id,c.name,c.cycle,c.academic_year FROM classes c';
  const params = [];
  if (req.user.role === 'teacher') { sql += ' JOIN teacher_assignments ta ON ta.class_id=c.id WHERE ta.teacher_id=?'; params.push(req.user.id); }
  else if (req.user.role === 'student') { sql += ' JOIN students s ON s.class_id=c.id WHERE s.user_id=? AND s.active=1'; params.push(req.user.id); }
  else sql += ' WHERE c.active=1';
  sql += ' ORDER BY c.academic_year DESC,COALESCE((SELECT cc.sort_order FROM catalog_classes cc WHERE cc.class_id=c.id),999999),c.name';
  const [rows] = await db.execute(sql, params);
  return res.json({ success: true, data: rows });
});

app.post('/api/classes', authenticate, requireRole('admin'), async (req, res) => {
  const name = cleanText(req.body?.name, 100), cycle = cleanText(req.body?.cycle, 80), academicYear = cleanText(req.body?.academicYear, 20);
  if (!name || !cycle || !academicYear) return fail(res, 400, 'Nom, cycle et année académique sont obligatoires.');
  try {
    const [result] = await db.execute('INSERT INTO classes (name,cycle,academic_year) VALUES (?,?,?)', [name, cycle, academicYear]);
    await db.execute("INSERT INTO catalog_classes (class_id,sort_order,source_status) SELECT ?,COALESCE(MAX(sort_order),0)+1,'Programme de l’établissement' FROM catalog_classes",[result.insertId]);
    await db.execute('INSERT INTO school_classes (class_id,school_id) SELECT ?,id FROM schools ORDER BY id LIMIT 1',[result.insertId]);
    await audit(req, 'create', 'classes', result.insertId, { name, academicYear });
    return res.status(201).json({ success: true, id: result.insertId });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return fail(res, 409, 'Cette classe existe déjà pour cette année.');
    return fail(res, 500, 'Impossible de créer la classe.');
  }
});

app.put('/api/classes/:id', authenticate, requireRole('admin'), async (req, res) => {
  if (!validId(req.params.id)) return fail(res, 400, 'Identifiant invalide.');
  const name = cleanText(req.body?.name, 100), cycle = cleanText(req.body?.cycle, 80), academicYear = cleanText(req.body?.academicYear, 20);
  if (!name || !cycle || !academicYear) return fail(res, 400, 'Nom, cycle et année académique sont obligatoires.');
  try {
    const [result] = await db.execute('UPDATE classes SET name=?,cycle=?,academic_year=? WHERE id=? AND active=1', [name, cycle, academicYear, req.params.id]);
    if (!result.affectedRows) return fail(res, 404, 'Classe introuvable.');
    await audit(req, 'update', 'classes', Number(req.params.id));
    return res.json({ success: true });
  } catch (error) { return fail(res, error.code === 'ER_DUP_ENTRY' ? 409 : 500, error.code === 'ER_DUP_ENTRY' ? 'Cette classe existe déjà pour cette année.' : 'Impossible de modifier la classe.'); }
});

app.delete('/api/classes/:id', authenticate, requireRole('admin'), async (req, res) => {
  if (!validId(req.params.id)) return fail(res, 400, 'Identifiant invalide.');
  const [result] = await db.execute('UPDATE classes SET active=0 WHERE id=? AND active=1', [req.params.id]);
  if (!result.affectedRows) return fail(res, 404, 'Classe introuvable.');
  await audit(req, 'archive', 'classes', Number(req.params.id));
  return res.json({ success: true });
});

app.get('/api/subjects', authenticate, async (req, res) => {
  let sql = 'SELECT DISTINCT s.id,s.code,s.name,s.coefficient FROM subjects s';
  const params = [];
  if (req.user.role === 'teacher') { sql += ' JOIN teacher_assignments ta ON ta.subject_id=s.id WHERE ta.teacher_id=?'; params.push(req.user.id); }
  else if (req.user.role === 'student') { sql += ' JOIN assessments a ON a.subject_id=s.id JOIN grades g ON g.assessment_id=a.id JOIN students st ON st.id=g.student_id WHERE st.user_id=? AND a.published=1'; params.push(req.user.id); }
  else sql += ' WHERE s.active=1';
  sql += ' ORDER BY s.name';
  const [rows] = await db.execute(sql, params);
  return res.json({ success: true, data: rows });
});

app.post('/api/subjects', authenticate, requireRole('admin'), async (req, res) => {
  const code = cleanText(req.body?.code, 30).toUpperCase(), name = cleanText(req.body?.name, 120), coefficient = Number(req.body?.coefficient ?? 1);
  if (!code || !name || !Number.isFinite(coefficient) || coefficient <= 0 || coefficient > 100) return fail(res, 400, 'Code, nom et coefficient valide sont requis.');
  try {
    const [result] = await db.execute('INSERT INTO subjects (code,name,coefficient) VALUES (?,?,?)', [code, name, coefficient]);
    await audit(req, 'create', 'subjects', result.insertId, { code });
    return res.status(201).json({ success: true, id: result.insertId });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return fail(res, 409, 'Ce code matière existe déjà.');
    return fail(res, 500, 'Impossible de créer la matière.');
  }
});

app.put('/api/subjects/:id', authenticate, requireRole('admin'), async (req, res) => {
  if (!validId(req.params.id)) return fail(res, 400, 'Identifiant invalide.');
  const code = cleanText(req.body?.code, 30).toUpperCase(), name = cleanText(req.body?.name, 120), coefficient = Number(req.body?.coefficient);
  if (!code || !name || !Number.isFinite(coefficient) || coefficient <= 0 || coefficient > 100) return fail(res, 400, 'Code, nom et coefficient valide sont requis.');
  try {
    const [result] = await db.execute('UPDATE subjects SET code=?,name=?,coefficient=? WHERE id=? AND active=1', [code, name, coefficient, req.params.id]);
    if (!result.affectedRows) return fail(res, 404, 'Matière introuvable.');
    await audit(req, 'update', 'subjects', Number(req.params.id), { code });
    return res.json({ success: true });
  } catch (error) { return fail(res, error.code === 'ER_DUP_ENTRY' ? 409 : 500, error.code === 'ER_DUP_ENTRY' ? 'Ce code matière existe déjà.' : 'Impossible de modifier la matière.'); }
});

app.delete('/api/subjects/:id', authenticate, requireRole('admin'), async (req, res) => {
  if (!validId(req.params.id)) return fail(res, 400, 'Identifiant invalide.');
  const [result] = await db.execute('UPDATE subjects SET active=0 WHERE id=? AND active=1', [req.params.id]);
  if (!result.affectedRows) return fail(res, 404, 'Matière introuvable.');
  await audit(req, 'archive', 'subjects', Number(req.params.id));
  return res.json({ success: true });
});

app.get('/api/teachers', authenticate, requireRole('admin'), async (_req, res) => {
  const [rows] = await db.execute("SELECT id,full_name,email,active,created_at FROM users WHERE role='teacher' AND active=1 ORDER BY full_name");
  return res.json({ success: true, data: rows });
});

app.post('/api/teachers', authenticate, requireRole('admin'), async (req, res) => {
  const fullName = cleanText(req.body?.fullName), email = cleanText(req.body?.email, 190).toLowerCase(), password = typeof req.body?.temporaryPassword === 'string' ? req.body.temporaryPassword : '';
  if (!fullName || !validEmail(email) || password.length < 14 || password.length > 72) return fail(res, 400, 'Nom, e-mail valide et mot de passe provisoire de 14 caractères minimum requis.');
  try {
    const [result] = await db.execute('INSERT INTO users (full_name,email,password_hash,role,must_change_password) VALUES (?,?,?,\'teacher\',1)', [fullName, email, await bcrypt.hash(password, 12)]);
    await audit(req, 'create', 'users', result.insertId, { role: 'teacher' });
    return res.status(201).json({ success: true, id: result.insertId, message: 'Compte créé. Transmettez le mot de passe provisoire par un canal sûr.' });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return fail(res, 409, 'Cette adresse e-mail possède déjà un compte.');
    return fail(res, 500, 'Impossible de créer le compte enseignant.');
  }
});

app.delete('/api/teachers/:id', authenticate, requireRole('admin'), async (req, res) => {
  if (!validId(req.params.id)) return fail(res, 400, 'Identifiant invalide.');
  const [result] = await db.execute("UPDATE users SET active=0,session_version=session_version+1 WHERE id=? AND role='teacher' AND active=1", [req.params.id]);
  if (!result.affectedRows) return fail(res, 404, 'Enseignant introuvable.');
  await audit(req, 'deactivate', 'users', Number(req.params.id), { role: 'teacher' });
  return res.json({ success: true });
});

app.get('/api/assignments', authenticate, requireRole('admin', 'teacher'), async (req, res) => {
  let sql = 'SELECT ta.id,ta.teacher_id AS teacherId,ta.class_id AS classId,ta.subject_id AS subjectId,u.full_name AS teacherName,c.name AS className,s.name AS subjectName FROM teacher_assignments ta JOIN users u ON u.id=ta.teacher_id JOIN classes c ON c.id=ta.class_id JOIN subjects s ON s.id=ta.subject_id';
  const params = [];
  if (req.user.role === 'teacher') { sql += ' WHERE ta.teacher_id=?'; params.push(req.user.id); }
  sql += ' ORDER BY u.full_name,c.name,s.name';
  const [rows] = await db.execute(sql, params);
  return res.json({ success: true, data: rows });
});

app.post('/api/assignments', authenticate, requireRole('admin'), async (req, res) => {
  const teacherId = Number(req.body?.teacherId), classId = Number(req.body?.classId), subjectId = Number(req.body?.subjectId);
  if (![teacherId, classId, subjectId].every(validId)) return fail(res, 400, 'Enseignant, classe et matière sont obligatoires.');
  try {
    if (!await belongsToCurriculum(classId,subjectId)) return fail(res,400,'Cette matière ne figure pas au programme de la classe.');
    const [teachers] = await db.execute("SELECT id FROM users WHERE id=? AND role='teacher' AND active=1", [teacherId]);
    if (!teachers.length) return fail(res, 404, 'Enseignant introuvable.');
    const [result] = await db.execute('INSERT INTO teacher_assignments (teacher_id,class_id,subject_id) VALUES (?,?,?)', [teacherId, classId, subjectId]);
    await audit(req, 'assign', 'teacher_assignments', result.insertId, { teacherId, classId, subjectId });
    return res.status(201).json({ success: true, id: result.insertId });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return fail(res, 409, 'Cette affectation existe déjà.');
    if (error.code === 'ER_NO_REFERENCED_ROW_2') return fail(res, 400, 'Classe ou matière introuvable.');
    return fail(res, 500, 'Impossible d’enregistrer l’affectation.');
  }
});

app.get('/api/assessments', authenticate, async (req, res) => {
  const params = [];
  let sql = 'SELECT a.id,a.title,a.assessment_type AS type,a.period,a.weight,a.max_score AS maxScore,a.held_on AS heldOn,a.published,a.class_id AS classId,a.subject_id AS subjectId,a.teacher_id AS teacherId,c.name AS className,s.name AS subjectName,u.full_name AS teacherName FROM assessments a JOIN classes c ON c.id=a.class_id JOIN subjects s ON s.id=a.subject_id JOIN users u ON u.id=a.teacher_id';
  if (req.user.role === 'teacher') { sql += ' WHERE a.teacher_id=?'; params.push(req.user.id); }
  else if (req.user.role === 'student') { sql += ' JOIN students st ON st.class_id=a.class_id JOIN grades own_grade ON own_grade.assessment_id=a.id AND own_grade.student_id=st.id WHERE st.user_id=? AND a.published=1'; params.push(req.user.id); }
  if (validId(req.query.classId)) { sql += params.length ? ' AND a.class_id=?' : ' WHERE a.class_id=?'; params.push(Number(req.query.classId)); }
  sql += ' ORDER BY a.held_on DESC,a.id DESC LIMIT 300';
  const [rows] = await db.execute(sql, params);
  return res.json({ success: true, data: rows });
});

app.post('/api/assessments', authenticate, requireRole('admin', 'teacher'), async (req, res) => {
  const classId = Number(req.body?.classId), subjectId = Number(req.body?.subjectId);
  const title = cleanText(req.body?.title), type = cleanText(req.body?.type, 60), period = cleanText(req.body?.period, 80);
  const weight = Number(req.body?.weight), maxScore = Number(req.body?.maxScore), heldOn = req.body?.heldOn || null;
  const teacherId = req.user.role === 'teacher' ? req.user.id : Number(req.body?.teacherId);
  if (![classId, subjectId, teacherId].every(validId) || !title || !type || !period || !Number.isFinite(weight) || weight <= 0 || weight > 100 || !Number.isFinite(maxScore) || maxScore <= 0 || maxScore > 1000) return fail(res, 400, 'Vérifiez la classe, la matière, le titre, la période, le poids et le barème.');
  try {
    if (!await belongsToCurriculum(classId,subjectId)) return fail(res,400,'Cette matière ne figure pas au programme de la classe.');
    if (req.user.role === 'teacher' && !await hasAssignment(req.user, classId, subjectId)) return fail(res, 403, 'Cette classe et cette matière ne vous sont pas affectées.');
    if (req.user.role === 'admin') {
      const [assignedTeacher] = await db.execute("SELECT ta.id FROM teacher_assignments ta JOIN users u ON u.id=ta.teacher_id WHERE ta.teacher_id=? AND ta.class_id=? AND ta.subject_id=? AND u.role='teacher' AND u.active=1 LIMIT 1", [teacherId, classId, subjectId]);
      if (!assignedTeacher.length) return fail(res, 400, 'Affectez d’abord cet enseignant à la classe et à la matière.');
    }
    const [result] = await db.execute('INSERT INTO assessments (class_id,subject_id,teacher_id,title,assessment_type,period,weight,max_score,held_on) VALUES (?,?,?,?,?,?,?,?,?)', [classId, subjectId, teacherId, title, type, period, weight, maxScore, heldOn]);
    await audit(req, 'create', 'assessments', result.insertId, { classId, subjectId, period });
    return res.status(201).json({ success: true, id: result.insertId });
  } catch (error) {
    if (error.code === 'ER_NO_REFERENCED_ROW_2') return fail(res, 400, 'Une sélection est introuvable.');
    return fail(res, 500, 'Impossible de créer l’évaluation.');
  }
});

app.get('/api/grades', authenticate, async (req, res) => {
  const params = [];
  let sql = 'SELECT g.id,g.score,g.result_status AS status,g.comment,a.id AS assessmentId,a.title,a.assessment_type AS type,a.period,a.weight,a.max_score AS maxScore,a.published,s.id AS studentId,s.full_name AS studentName,s.matricule,c.name AS className,sub.name AS subjectName FROM grades g JOIN assessments a ON a.id=g.assessment_id JOIN students s ON s.id=g.student_id JOIN classes c ON c.id=s.class_id JOIN subjects sub ON sub.id=a.subject_id WHERE s.active=1';
  if (req.user.role === 'teacher') { sql += ' AND a.teacher_id=?'; params.push(req.user.id); }
  else if (req.user.role === 'student') { sql += ' AND s.user_id=? AND a.published=1'; params.push(req.user.id); }
  if (validId(req.query.classId)) { sql += ' AND a.class_id=?'; params.push(Number(req.query.classId)); }
  if (validId(req.query.assessmentId)) { sql += ' AND a.id=?'; params.push(Number(req.query.assessmentId)); }
  sql += ' ORDER BY a.held_on DESC,s.full_name LIMIT 2000';
  const [rows] = await db.execute(sql, params);
  return res.json({ success: true, data: rows });
});

app.put('/api/assessments/:id/grades', authenticate, requireRole('admin', 'teacher'), async (req, res) => {
  if (!validId(req.params.id) || !Array.isArray(req.body?.grades) || req.body.grades.length > 500) return fail(res, 400, 'Liste de notes invalide.');
  const [assessmentRows] = await db.execute('SELECT id,class_id,subject_id,teacher_id,max_score,published FROM assessments WHERE id=?', [req.params.id]);
  const assessment = assessmentRows[0];
  if (!assessment) return fail(res, 404, 'Évaluation introuvable.');
  if (assessment.published) return fail(res, 409, 'Cette évaluation est publiée et verrouillée. Demandez à un administrateur de la rouvrir.');
  if (req.user.role === 'teacher' && (assessment.teacher_id !== req.user.id || !await hasAssignment(req.user, assessment.class_id, assessment.subject_id))) return fail(res, 403, 'Cette évaluation ne vous est pas attribuée.');
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const entries = [];
    const seen = new Set();
    for (const item of req.body.grades) {
      const studentId = Number(item?.studentId);
      const score = item?.score === '' || item?.score === null || item?.score === undefined ? null : Number(item.score);
      const status = item?.status;
      const comment = cleanText(item?.comment, 500);
      if (!validId(studentId) || !['graded','absent','excused'].includes(status) || (status === 'graded' && (score === null || !Number.isFinite(score) || score < 0 || score > Number(assessment.max_score))) || (status !== 'graded' && score !== null)) throw Object.assign(new Error('score'), { code: 'INVALID_GRADE' });
      if (seen.has(studentId)) throw Object.assign(new Error('duplicate'), { code: 'INVALID_STUDENT' });
      seen.add(studentId);
      entries.push([assessment.id, studentId, score, status, comment || null, req.user.id]);
    }
    if (!entries.length) throw Object.assign(new Error('empty'), { code: 'INVALID_GRADE' });
    const ids = [...seen];
    const [students] = await connection.execute(`SELECT id FROM students WHERE class_id=? AND active=1 AND id IN (${ids.map(() => '?').join(',')})`, [assessment.class_id, ...ids]);
    if (students.length !== ids.length) throw Object.assign(new Error('student'), { code: 'INVALID_STUDENT' });
    await connection.execute(`INSERT INTO grades (assessment_id,student_id,score,result_status,comment,entered_by) VALUES ${entries.map(() => '(?,?,?,?,?,?)').join(',')} ON DUPLICATE KEY UPDATE score=VALUES(score),result_status=VALUES(result_status),comment=VALUES(comment),entered_by=VALUES(entered_by)`, entries.flat());
    await connection.commit();
    await audit(req, 'upsert', 'grades', assessment.id, { entries: req.body.grades.length });
    return res.json({ success: true, updated: req.body.grades.length });
  } catch (error) {
    await connection.rollback();
    if (error.code === 'INVALID_GRADE') return fail(res, 400, 'Pour chaque étudiant, indiquez une note valide ou choisissez absent/exempté.');
    if (error.code === 'INVALID_STUDENT') return fail(res, 400, 'Un étudiant ne fait pas partie de cette classe active.');
    console.error('grade save failed:', error.code || 'database error');
    return fail(res, 500, 'Les notes n’ont pas été enregistrées.');
  } finally { connection.release(); }
});

app.patch('/api/assessments/:id/publish', authenticate, requireRole('admin', 'teacher'), async (req, res) => {
  if (!validId(req.params.id)) return fail(res, 400, 'Identifiant invalide.');
  const [rows] = await db.execute('SELECT id,teacher_id,class_id,subject_id,published FROM assessments WHERE id=?', [req.params.id]);
  const assessment = rows[0];
  if (!assessment) return fail(res, 404, 'Évaluation introuvable.');
  if (req.user.role === 'teacher' && (assessment.teacher_id !== req.user.id || !await hasAssignment(req.user, assessment.class_id, assessment.subject_id))) return fail(res, 403, 'Cette évaluation ne vous est pas attribuée.');
  const publish = Boolean(req.body?.published);
  if (assessment.published && publish === false && req.user.role !== 'admin') return fail(res, 403, 'Seul l’administrateur peut rouvrir une évaluation publiée.');
  if (publish) {
    const [missing] = await db.execute('SELECT COUNT(*) AS total FROM students s WHERE s.class_id=? AND s.active=1 AND NOT EXISTS (SELECT 1 FROM grades g WHERE g.student_id=s.id AND g.assessment_id=?)', [assessment.class_id, assessment.id]);
    if (Number(missing[0].total) > 0) return fail(res, 409, 'Renseignez ou marquez explicitement absentes toutes les lignes avant publication.');
  }
  await db.execute('UPDATE assessments SET published=? WHERE id=?', [publish ? 1 : 0, assessment.id]);
  await audit(req, publish ? 'publish' : 'reopen', 'assessments', assessment.id);
  return res.json({ success: true, published: publish });
});

app.get('/api/settings', authenticate, requireRole('admin'), async (_req, res) => {
  const [rows] = await db.execute('SELECT setting_key,setting_value FROM app_settings ORDER BY setting_key');
  return res.json({ success: true, data: Object.fromEntries(rows.map(row => [row.setting_key, row.setting_value])) });
});

app.put('/api/settings/grading-scale', authenticate, requireRole('admin'), async (req, res) => {
  const scale = Number(req.body?.scale);
  if (!Number.isFinite(scale) || scale <= 0 || scale > 1000) return fail(res, 400, 'Le barème doit être un nombre supérieur à zéro.');
  await db.execute("INSERT INTO app_settings (setting_key,setting_value,updated_by) VALUES ('grading_scale',?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value),updated_by=VALUES(updated_by)", [String(scale), req.user.id]);
  await audit(req, 'update', 'app_settings', null, { setting: 'grading_scale', scale });
  return res.json({ success: true, scale });
});

app.get('/api/audit', authenticate, requireRole('admin'), async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit || 100), 1), 250);
  const [rows] = await db.execute('SELECT l.id,l.action,l.entity,l.entity_id AS entityId,l.details_json AS details,l.source_ip AS sourceIp,l.created_at AS createdAt,u.full_name AS actor FROM audit_logs l LEFT JOIN users u ON u.id=l.actor_id ORDER BY l.id DESC LIMIT ?', [limit]);
  return res.json({ success: true, data: rows.map(row => ({ ...row, details: row.details ? JSON.parse(row.details) : null })) });
});

app.get('/api/security-events', authenticate, requireRole('admin'), async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit || 100), 1), 250);
  const [rows] = await db.execute('SELECT e.id,e.event_type AS type,e.source_ip AS sourceIp,e.user_agent AS userAgent,e.created_at AS createdAt,u.email FROM security_events e LEFT JOIN users u ON u.id=e.user_id ORDER BY e.id DESC LIMIT ?', [limit]);
  return res.json({ success: true, data: rows });
});

registerManagement(app, db, authenticate, requireRole, fail, audit);
registerClassCatalog(app, db, authenticate, requireRole, fail, audit);
registerAcademicReports(app, db, authenticate, requireRole, fail, audit);
registerPublicPrograms(app, db, authenticate, requireRole, fail, audit);
app.use('/api', (_req, res) => fail(res, 404, 'Route API introuvable.'));
app.use((error, _req, res, _next) => {
  if (error?.type === 'entity.too.large') return fail(res, 413, 'Requête trop volumineuse.');
  console.error('unhandled API error:', error?.code || error?.name || 'Error');
  return fail(res, 500, 'Une erreur interne est survenue.');
});

const server = app.listen(PORT, '127.0.0.1', () => console.log(`EduGest API prête sur http://127.0.0.1:${PORT}`));
server.requestTimeout = 15000;
server.headersTimeout = 16000;
