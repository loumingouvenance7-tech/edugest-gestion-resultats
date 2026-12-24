import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity, Archive, BookOpen, Building2, Check, ChevronRight,
  ClipboardCheck, FileSpreadsheet, GraduationCap, LayoutDashboard, LockKeyhole,
  KeyRound, LogOut, Menu, Plus, Save, Search, Settings2, ShieldCheck, Users, X,
} from 'lucide-react';
import './App.css';
import { AcademicPolicy, AcademicReport } from './AcademicReport.jsx';
import { ClassesPage, StudentDirectory } from './AcademicCatalog.jsx';
import { PublicPrograms } from './PublicPrograms.jsx';
import { CycleSubjects } from './CycleSubjects.jsx';
import { subjectsForClass } from './catalog-utils.js';
import { ClassCoefficients } from './ClassCoefficients.jsx';
import { Bulletins } from './ManagementUI.jsx';
import { SchoolsPage, EnrollmentsPage, PedagogyPage } from './ManagementPages.jsx';
import './management.css';
import { SiteFooter } from './SiteFooter.jsx';
import './site-accessibility.css';

async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(path, {
      credentials: 'include',
      ...options,
      headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new Error('Le serveur EduGest ne répond pas. Vérifiez que l’API et MySQL sont démarrés.');
  }
  if (response.status === 502 || response.status === 504) {
    throw new Error('Le serveur EduGest ne répond pas au proxy. Lancez « Démarrer EduGest.bat » depuis le dossier du projet et vérifiez que MySQL est démarré dans XAMPP.');
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.message || `La requête a échoué (${response.status}).`);
  return result;
}

const navItems = [
  { id: 'dashboard', label: 'Vue générale', icon: LayoutDashboard, roles: ['admin', 'teacher'] },
  { id: 'students', label: 'Étudiants', icon: Users, roles: ['admin', 'teacher'] },
  { id: 'teachers', label: 'Enseignants', icon: GraduationCap, roles: ['admin'] },
  { id: 'classes', label: 'Classes & années', icon: Building2, roles: ['admin', 'teacher'] },
  { id: 'subjects', label: 'Matières', icon: BookOpen, roles: ['admin', 'teacher'] },
  { id: 'grades', label: 'Évaluations & notes', icon: ClipboardCheck, roles: ['admin', 'teacher'] },
  { id: 'reports', label: 'Relevés & moyennes', icon: FileSpreadsheet, roles: ['admin'] },
  { id: 'bulletins', label: 'Bulletins & relevés', icon: FileSpreadsheet, roles: ['admin'] },
  { id: 'pedagogy', label: 'Suivi pédagogique', icon: BookOpen, roles: ['admin','teacher'] },
  { id: 'enrollments', label: 'Inscriptions & paiements', icon: Users, roles: ['admin'] },
  { id: 'schools', label: 'Écoles & logos', icon: Building2, roles: ['admin'] },
  { id: 'results', label: 'Mes résultats', icon: FileSpreadsheet, roles: ['student'] },
  { id: 'audit', label: 'Journal d’activité', icon: Activity, roles: ['admin'] },
  { id: 'settings', label: 'Paramètres', icon: Settings2, roles: ['admin'] },
];

const emptyStudent = { fullName: '', matricule: '', classId: '', sex: '', email: '', phone: '', birthDate: '' };
const emptyTeacher = { fullName: '', email: '', temporaryPassword: '' };
const emptyAssessment = { title: '', type: 'Devoir', period: '', classId: '', subjectId: '', teacherId: '', weight: '1', maxScore: '', heldOn: '' };
const displayDate = new Date().toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

function App() {
  const [publicPage, setPublicPage] = useState(() => window.location.hash === '#programmes');
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [serviceMessage, setServiceMessage] = useState('');
  const [healthAttempt, setHealthAttempt] = useState(0);
  const [active, setActive] = useState('dashboard');
  const [navOpen, setNavOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [data, setData] = useState({});
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const loadVersion = useRef(0);
  const [selectedAssessment, setSelectedAssessment] = useState('');
  const [gradeRows, setGradeRows] = useState([]);

  useEffect(() => {
    const onHashChange = () => setPublicPage(window.location.hash === '#programmes');
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    api('/api/auth/me').then(({ user: currentUser }) => { setUser(currentUser); setActive(currentUser.role === 'student' ? 'results' : 'dashboard'); }).catch(() => setUser(null)).finally(() => setChecking(false));
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/health', { signal: controller.signal }).then(async response => {
      const result = await response.json().catch(() => ({}));
      if (!controller.signal.aborted) setServiceMessage(response.ok ? '' : result.message || 'L’API EduGest ne répond pas. Lancez « Démarrer EduGest.bat ».');
    }).catch(() => {
      if (!controller.signal.aborted) setServiceMessage('L’API EduGest ne répond pas. Lancez « Démarrer EduGest.bat ».');
    });
    return () => controller.abort();
  }, [healthAttempt]);

  const loadSection = useCallback(async (section = active) => {
    if (!user) return;
    const version = ++loadVersion.current;
    setBusy(true);
    setError('');
    try {
      const next = {};
      if (section === 'dashboard') next.dashboard = (await api('/api/dashboard')).data;
      if (section === 'students') {
        const [students, classes] = await Promise.all([
          api(`/api/students${debouncedQuery ? `?q=${encodeURIComponent(debouncedQuery)}` : ''}`), api('/api/classes'),
        ]);
        next.students = students.data; next.classes = classes.data;
      }
      if (section === 'teachers') {
        const [teachers, assignments, classes, subjects] = await Promise.all([api('/api/teachers'), api('/api/assignments'), api('/api/classes'), api('/api/subjects')]);
        next.teachers = teachers.data; next.assignments = assignments.data; next.classes = classes.data; next.subjects = subjects.data;
      }
      if (section === 'classes') next.classes = (await api('/api/classes')).data;
      if (section === 'reports') next.classes = (await api('/api/classes')).data;
      if (section === 'subjects') next.subjects = (await api('/api/subjects')).data;
      if (section === 'grades') {
        const requests = [api('/api/assessments'), api('/api/classes'), api('/api/subjects')];
        if (user.role === 'admin') requests.push(api('/api/teachers'));
        const results = await Promise.all(requests);
        next.assessments = results[0].data; next.classes = results[1].data; next.subjects = results[2].data;
        if (user.role === 'admin') next.teachers = results[3].data;
      }
      if (section === 'results') next.grades = (await api('/api/grades')).data;
      if (section === 'settings') next.settings = (await api('/api/settings')).data;
      if (section === 'audit') {
        const [audit, security] = await Promise.all([api('/api/audit'), api('/api/security-events')]);
        next.audit = audit.data; next.security = security.data;
      }
      if (['bulletins','pedagogy','enrollments','schools'].includes(section)) next.classes = (await api('/api/classes')).data;
      if (section === 'pedagogy') {
        const [subjects,assignments]=await Promise.all([api('/api/subjects'),api('/api/assignments')]);
        next.subjects=subjects.data;next.assignments=assignments.data;
      }
      if (['subjects','teachers','grades','bulletins','pedagogy'].includes(section)) next.catalog = (await api('/api/public/catalog')).data;
      if (version === loadVersion.current) setData(previous => ({ ...previous, ...next }));
    } catch (requestError) { if (version === loadVersion.current) setError(requestError.message); }
    finally { if (version === loadVersion.current) setBusy(false); }
  }, [user, active, debouncedQuery]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => { if (!cancelled) loadSection(active); });
    return () => { cancelled = true; };
  }, [loadSection, active]);

  async function submit(path, method, body, successMessage, reload = active) {
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await api(path, { method, body });
      setNotice(result.message || successMessage);
      await loadSection(reload);
      return result;
    } catch (requestError) { setError(requestError.message); return null; }
    finally { setBusy(false); }
  }

  async function signOut() {
    try { await api('/api/auth/logout', { method: 'POST', body: {} }); } catch { /* clear local view even if API is down */ }
    loadVersion.current++; setUser(null); setData({}); setActive('dashboard'); setQuery(''); setSelectedAssessment(''); setGradeRows([]); setBusy(false);
  }

  if (publicPage) return <PublicPrograms api={api} />;
  if (checking) return <div className="loading-screen"><span className="loader" /><p>Ouverture de l’espace sécurisé…</p></div>;
  if (!user) return <>{serviceMessage && <div className="service-notice" role="alert"><span>{serviceMessage}</span><button type="button" onClick={() => setHealthAttempt(value => value + 1)}>Réessayer</button></div>}<div className="login-layout"><Login onLogin={currentUser => { setActive(currentUser.role === 'student' ? 'results' : 'dashboard'); setUser(currentUser); }} /><a className="public-program-entry" href="#programmes"><BookOpen size={16} />Consulter les programmes</a><SiteFooter /></div></>;
  if (user.mustChangePassword) return <PasswordChange onDone={nextUser => setUser(nextUser || { ...user, mustChangePassword: false })} onLogout={signOut} />;

  const items = navItems.filter(item => item.roles.includes(user.role));
  const current = items.find(item => item.id === active) || items[0];

  return (
    <div className="app-shell">
      {navOpen && <button className="nav-scrim" aria-label="Fermer le menu" onClick={() => setNavOpen(false)} />}
      <aside className={`sidebar ${navOpen ? 'sidebar-open' : ''}`}>
        <a className="brand" href="#accueil" onClick={event => event.preventDefault()}>
          <span className="brand-mark"><GraduationCap size={24} /></span>
          <span><strong>EduGest</strong><small>Gestion académique</small></span>
        </a>
        <div className="nav-caption">ESPACE DE TRAVAIL</div>
        <nav className="side-nav" aria-label="Navigation principale">
          {items.map(item => {
            const ItemIcon = item.icon;
            return <button key={item.id} className={`nav-link ${active === item.id ? 'is-active' : ''}`} onClick={() => { setActive(item.id); setNavOpen(false); setError(''); setNotice(''); }}><ItemIcon size={18} /><span>{item.label}</span>{active === item.id && <ChevronRight className="nav-chevron" size={15} />}</button>;
          })}
          <a className="nav-link" href="#programmes"><BookOpen size={18} /><span>Catalogue public</span></a>
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy-note"><ShieldCheck size={17} /><span>Données académiques protégées</span></div>
          <div className="account-card"><div className="avatar">{initials(user.fullName)}</div><div className="account-copy"><strong>{user.fullName}</strong><small>{roleLabel(user.role)}</small></div><button className="signout-button" onClick={signOut} title="Se déconnecter" aria-label="Se déconnecter"><LogOut size={17} /></button></div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="top-left"><button className="mobile-menu" onClick={() => setNavOpen(true)} aria-label="Ouvrir le menu"><Menu size={22} /></button><div className="breadcrumbs"><span>EduGest</span><ChevronRight size={15} /><strong>{current.label}</strong></div></div>
          <div className="top-meta"><span className="online-indicator" /> Accès sécurisé <span className="top-divider" /> <span>{displayDate}</span></div>
        </header>
        <section className="page-content">
          {error && <div className="flash flash-error" role="alert"><X size={17} />{error}</div>}
          {notice && <div className="flash flash-success" role="status"><Check size={17} />{notice}</div>}
          {busy && <div className="busy-line" aria-label="Chargement" />}
          {active === 'dashboard' && <Dashboard data={data.dashboard} onNavigate={setActive} user={user} />}
          {active === 'students' && (user.role === 'teacher' ? <StudentDirectory students={data.students || []} query={query} setQuery={setQuery} /> : <StudentsPage students={data.students || []} classes={data.classes || []} query={query} setQuery={setQuery} onSubmit={submit} busy={busy} />)}
          {active === 'teachers' && <TeachersPage data={data} onSubmit={submit} busy={busy} />}
          {active === 'classes' && <><ClassesPage classes={data.classes || []} onSubmit={submit} busy={busy} user={user} />{user.role === 'admin' && <ClassCoefficients api={api} classes={data.classes || []} />}</>}
          {active === 'subjects' && <CycleSubjects api={api} data={data} onSubmit={submit} busy={busy} user={user} />}
          {active === 'grades' && <GradesPage data={data} user={user} onSubmit={submit} busy={busy} selectedAssessment={selectedAssessment} setSelectedAssessment={setSelectedAssessment} gradeRows={gradeRows} setGradeRows={setGradeRows} />}
          {active === 'reports' && <AcademicReport api={api} classes={data.classes || []} />}
          {active === 'bulletins' && <Bulletins api={api} classes={data.classes || []} catalog={data.catalog || []} />}
          {active === 'schools' && <SchoolsPage api={api} classes={data.classes || []} />}
          {active === 'enrollments' && <EnrollmentsPage api={api} classes={data.classes || []} />}
          {active === 'pedagogy' && <PedagogyPage api={api} classes={data.classes || []} catalog={data.catalog || []} subjects={data.subjects || []} assignments={data.assignments || []} user={user} />}
          {active === 'results' && <><AcademicReport api={api} student /><ResultsPage grades={data.grades || []} /></>}
          {active === 'settings' && <><SettingsPage key={data.settings?.grading_scale || 'unset'} settings={data.settings || {}} onSubmit={submit} busy={busy} /><AcademicPolicy key={JSON.stringify(data.settings || {})} settings={data.settings || {}} onSubmit={submit} busy={busy} /></>}
          {active === 'audit' && <AuditPage audit={data.audit || []} security={data.security || []} />}
        </section>
        <SiteFooter role={user.role} onNavigate={id => { setActive(id); setError(''); setNotice(''); }} />
      </main>
    </div>
  );
}

function Login({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function handleSubmit(event) {
    event.preventDefault(); setBusy(true); setError('');
    try { const result = await api('/api/auth/login', { method: 'POST', body: { email, password } }); onLogin(result.user); }
    catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }
  return <main className="login-page"><section className="login-story"><a className="login-brand" href="#accueil"><span className="brand-mark"><GraduationCap size={24} /></span>EduGest</a><div className="story-copy"><p className="eyebrow">ESPACE ACADÉMIQUE SÉCURISÉ</p><h1>Un suivi clair.<br /><em>Des décisions éclairées.</em></h1><p>Centralisez les dossiers, les évaluations et les résultats de votre établissement dans un espace conçu pour le travail quotidien.</p><div className="story-points"><span><ShieldCheck size={17} />Accès par rôle</span><span><ClipboardCheck size={17} />Saisie traçable</span><span><Users size={17} />Dossiers structurés</span></div></div><div className="story-footer">EduGest <span>·</span> Gestion académique</div></section><section className="login-panel"><form className="login-form" onSubmit={handleSubmit}><div className="login-lock"><LockKeyhole size={20} /></div><p className="eyebrow">CONNEXION</p><h2>Bienvenue</h2><p className="muted">Connectez-vous à votre espace de travail.</p>{error && <div className="flash flash-error" role="alert">{error}</div>}<label>Adresse e-mail<input type="email" autoComplete="username" required maxLength={190} value={email} onChange={event => setEmail(event.target.value)} /></label><label>Mot de passe<input type="password" autoComplete="current-password" required maxLength={72} value={password} onChange={event => setPassword(event.target.value)} /></label><button className="button-primary full-width" disabled={busy}>{busy ? 'Vérification…' : 'Ouvrir ma session'}<ChevronRight size={17} /></button><p className="login-foot"><ShieldCheck size={15} /> Vos informations sont visibles selon votre rôle.</p></form></section></main>;
}

function PasswordChange({ onDone, onLogout }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault(); setError('');
    if (newPassword !== confirm) { setError('Les deux nouveaux mots de passe ne correspondent pas.'); return; }
    setBusy(true);
    try { await api('/api/auth/password', { method: 'POST', body: { currentPassword, newPassword } }); onDone(); }
    catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }
  return <main className="standalone-page"><form className="login-form password-form" onSubmit={submit}><div className="login-lock"><LockKeyhole size={20} /></div><p className="eyebrow">SÉCURITÉ DU COMPTE</p><h2>Choisissez votre mot de passe</h2><p className="muted">Le mot de passe provisoire doit être remplacé avant d’accéder aux données.</p>{error && <div className="flash flash-error" role="alert">{error}</div>}<label>Mot de passe provisoire<input type="password" required autoComplete="current-password" value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} /></label><label>Nouveau mot de passe (12 à 72 caractères)<input type="password" required minLength={12} maxLength={72} autoComplete="new-password" value={newPassword} onChange={event => setNewPassword(event.target.value)} /></label><label>Confirmer le nouveau mot de passe<input type="password" required minLength={12} maxLength={72} autoComplete="new-password" value={confirm} onChange={event => setConfirm(event.target.value)} /></label><button className="button-primary full-width" disabled={busy}>{busy ? 'Mise à jour…' : 'Enregistrer le nouveau mot de passe'}</button><button type="button" className="button-quiet full-width" onClick={onLogout}>Se déconnecter</button></form></main>;
}

function Dashboard({ data, onNavigate, user }) {
  const cards = [
    { label: 'Étudiants actifs', value: data?.students ?? '—', icon: Users, color: 'blue' },
    { label: 'Enseignants', value: data?.teachers ?? '—', icon: GraduationCap, color: 'violet' },
    { label: 'Classes actives', value: data?.classes ?? '—', icon: Building2, color: 'amber' },
    { label: 'Évaluations', value: data?.assessments ?? '—', icon: ClipboardCheck, color: 'green' },
  ];
  return <><PageHeader eyebrow="PILOTAGE ACADÉMIQUE" title={`Bonjour, ${user.fullName.split(' ')[0]}`} description="Retrouvez en un coup d’œil les dossiers et opérations de votre établissement." action={<span className="status-pill"><span />{data ? 'Données actualisées' : 'Connexion à la base requise'}</span>} /><div className="stat-grid">{cards.map(card => { const Icon = card.icon; return <article className="stat-card" key={card.label}><span className={`stat-icon ${card.color}`}><Icon size={20} /></span><div><p>{card.label}</p><strong>{card.value}</strong></div><span className="stat-rule" /></article>; })}</div><div className="dashboard-grid"><article className="surface overview-card"><div className="surface-heading"><div><p className="eyebrow">ÉTAT DU SYSTÈME</p><h2>Votre espace académique</h2></div><ShieldCheck size={21} /></div><div className="system-check"><span className={data ? 'check-dot good' : 'check-dot pending'} /><div><strong>{data ? 'Base de données accessible' : 'En attente de connexion MySQL'}</strong><p>{data ? `Barème configuré : ${data.gradingScale ? `${data.gradingScale} points` : 'à régler dans Paramètres'}` : 'Démarrez le serveur API et MySQL pour charger les données réelles.'}</p></div></div><div className="system-check"><span className="check-dot good" /><div><strong>Session avec contrôle d’accès</strong><p>Les écrans et opérations disponibles dépendent de votre rôle.</p></div></div><div className="system-check"><span className="check-dot good" /><div><strong>Modifications enregistrées dans l’historique</strong><p>Les opérations sensibles laissent une trace dans le journal d’activité.</p></div></div></article><article className="surface quick-actions"><div className="surface-heading"><div><p className="eyebrow">RACCOURCIS</p><h2>Actions fréquentes</h2></div></div>{user.role === 'admin' && <button onClick={() => onNavigate('students')}><Users size={18} /><span><strong>Ajouter un étudiant</strong><small>Créer ou mettre à jour un dossier</small></span><ChevronRight size={17} /></button>}<button onClick={() => onNavigate('grades')}><ClipboardCheck size={18} /><span><strong>Gérer les évaluations</strong><small>Saisir puis publier des notes</small></span><ChevronRight size={17} /></button><button onClick={() => onNavigate(user.role === 'admin' ? 'audit' : 'classes')}><Activity size={18} /><span><strong>{user.role === 'admin' ? 'Consulter l’activité' : 'Voir mes classes'}</strong><small>{user.role === 'admin' ? 'Suivre les actions administratives' : 'Classes et matières affectées'}</small></span><ChevronRight size={17} /></button></article></div><div className="notice-card"><ShieldCheck size={18} /><p><strong>Protection des résultats</strong><span>Les notes publiées sont verrouillées. Toute correction après publication doit être effectuée par un administrateur et reste journalisée.</span></p></div></>;
}

function StudentsPage({ students, classes, query, setQuery, onSubmit, busy }) {
  const [form, setForm] = useState(emptyStudent);
  const [editing, setEditing] = useState(null);
  const [accessFor, setAccessFor] = useState(null);
  const [accessForm, setAccessForm] = useState({ email: '', temporaryPassword: '' });
  const change = event => setForm(current => ({ ...current, [event.target.name]: event.target.value }));
  async function save(event) {
    event.preventDefault();
    const result = await onSubmit(editing ? `/api/students/${editing}` : '/api/students', editing ? 'PUT' : 'POST', form, 'Dossier étudiant enregistré.');
    if (result) { setForm(emptyStudent); setEditing(null); }
  }
  async function createStudentAccess(event) {
    event.preventDefault();
    const result = await onSubmit(`/api/students/${accessFor.id}/account`, 'POST', accessForm, 'Accès étudiant créé.');
    if (result) { setAccessFor(null); setAccessForm({ email: '', temporaryPassword: '' }); }
  }
  function edit(student) { setEditing(student.id); setForm({ fullName: student.full_name || '', matricule: student.matricule || '', classId: String(student.class_id || student.classId || ''), sex: student.sex || '', email: student.email || '', phone: student.phone || '', birthDate: student.birth_date ? String(student.birth_date).slice(0, 10) : '' }); }
  return <><PageHeader eyebrow="DOSSIERS & INSCRIPTIONS" title="Étudiants" description="Organisez les dossiers et inscriptions par classe et année académique." /><div className="module-layout"><article className="surface form-surface"><div className="surface-heading"><div><p className="eyebrow">{editing ? 'MISE À JOUR' : 'NOUVEAU DOSSIER'}</p><h2>{editing ? 'Modifier l’étudiant' : 'Ajouter un étudiant'}</h2></div></div><form className="data-form" onSubmit={save}><label>Nom complet<input name="fullName" required maxLength={160} value={form.fullName} onChange={change} placeholder="Nom et prénoms" /></label><label>Matricule<input name="matricule" required maxLength={50} value={form.matricule} onChange={change} placeholder="Identifiant unique" /></label><label>Classe<select name="classId" required value={form.classId} onChange={change}><option value="">Choisir une classe</option>{classes.map(item => <option key={item.id} value={item.id}>{item.name} · {item.academic_year}</option>)}</select></label><div className="form-split"><label>Sexe<select name="sex" value={form.sex || ''} onChange={change}><option value="">Non renseigné</option><option value="F">Féminin</option><option value="M">Masculin</option><option value="X">Autre / non précisé</option></select></label><label>Date de naissance<input type="date" name="birthDate" value={form.birthDate ? String(form.birthDate).slice(0, 10) : ''} onChange={change} /></label></div><label>E-mail (facultatif)<input type="email" name="email" maxLength={190} value={form.email || ''} onChange={change} /></label><label>Téléphone (facultatif)<input name="phone" maxLength={40} value={form.phone || ''} onChange={change} /></label><button className="button-primary" disabled={busy}><Save size={16} />{editing ? 'Enregistrer' : 'Créer le dossier'}</button>{editing && <button type="button" className="button-quiet" onClick={() => { setForm(emptyStudent); setEditing(null); }}>Annuler la modification</button>}</form></article><article className="surface table-surface"><div className="surface-heading"><div><p className="eyebrow">REGISTRE ACTIF</p><h2>Liste des étudiants <span className="count-badge">{students.length}</span></h2></div><label className="search-control"><Search size={16} /><input aria-label="Rechercher" placeholder="Nom ou matricule" value={query} onChange={event => setQuery(event.target.value)} /></label></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Étudiant</th><th>Matricule</th><th>Classe</th><th>E-mail</th><th>Accès</th><th>Actions</th></tr></thead><tbody>{students.map(student => <tr key={student.id}><td><strong>{student.full_name}</strong><small>{student.sex || '—'}</small></td><td>{student.matricule}</td><td>{student.class_name}</td><td>{student.email || '—'}</td><td>{student.userId ? <span className="publish-state published">Actif</span> : <button className="link-action" onClick={() => { setAccessFor(student); setAccessForm({ email: student.email || '', temporaryPassword: '' }); }}><KeyRound size={14} />Créer</button>}</td><td><div className="row-actions"><button className="icon-action" onClick={() => edit(student)} aria-label={`Modifier ${student.full_name}`}><Settings2 size={16} /></button><button className="icon-action danger" onClick={() => window.confirm(`Archiver le dossier de ${student.full_name} ? Les résultats resteront conservés.`) && onSubmit(`/api/students/${student.id}`, 'DELETE', {}, 'Dossier archivé.')} aria-label={`Archiver ${student.full_name}`}><Archive size={16} /></button></div></td></tr>)}</tbody></table>{students.length === 0 && <EmptyState title="Aucun étudiant pour le moment" text="Ajoutez une classe, puis enregistrez le premier dossier." />}</div></article></div>{accessFor && <div className="dialog-backdrop" onClick={() => setAccessFor(null)}><form className="dialog-card" onSubmit={createStudentAccess} onClick={event => event.stopPropagation()}><button type="button" className="dialog-close" aria-label="Fermer" onClick={() => setAccessFor(null)}><X size={18} /></button><p className="eyebrow">PORTAIL ÉTUDIANT</p><h2>Créer l’accès de {accessFor.full_name}</h2><p className="muted">L’étudiant devra remplacer ce mot de passe dès sa première connexion. Remets-le lui par un canal sûr.</p><label>E-mail<input type="email" required maxLength={190} value={accessForm.email} onChange={event => setAccessForm({ ...accessForm, email: event.target.value })} /></label><label>Mot de passe provisoire (14 caractères minimum)<input type="password" required minLength={14} maxLength={72} autoComplete="new-password" value={accessForm.temporaryPassword} onChange={event => setAccessForm({ ...accessForm, temporaryPassword: event.target.value })} /></label><button className="button-primary" disabled={busy}><KeyRound size={16} />Créer l’accès</button></form></div>}</>;
}

function TeachersPage({ data, onSubmit, busy }) {
  const [form, setForm] = useState(emptyTeacher);
  const [assignment, setAssignment] = useState({ teacherId: '', classId: '', subjectId: '' });
  async function saveTeacher(event) { event.preventDefault(); const result = await onSubmit('/api/teachers', 'POST', form, 'Compte enseignant créé.'); if (result) setForm(emptyTeacher); }
  async function saveAssignment(event) { event.preventDefault(); const result = await onSubmit('/api/assignments', 'POST', assignment, 'Affectation enregistrée.'); if (result) setAssignment({ teacherId: '', classId: '', subjectId: '' }); }
  return <><PageHeader eyebrow="ÉQUIPE PÉDAGOGIQUE" title="Enseignants" description="Créez les accès et affectez chaque enseignant à ses classes et matières." /><div className="module-layout"><article className="surface form-surface"><SectionTitle label="NOUVEL ACCÈS" title="Créer un compte enseignant" /><form className="data-form" onSubmit={saveTeacher}><label>Nom complet<input required maxLength={160} value={form.fullName} onChange={event => setForm({ ...form, fullName: event.target.value })} /></label><label>E-mail professionnel<input type="email" required maxLength={190} value={form.email} onChange={event => setForm({ ...form, email: event.target.value })} /></label><label>Mot de passe provisoire<input type="password" required minLength={14} maxLength={72} autoComplete="new-password" value={form.temporaryPassword} onChange={event => setForm({ ...form, temporaryPassword: event.target.value })} /><small>L’enseignant devra le remplacer à sa première connexion. Transmets-le par un canal sûr.</small></label><button className="button-primary" disabled={busy}><Plus size={16} />Créer le compte</button></form><div className="divider" /><SectionTitle label="AFFECTATIONS" title="Attribuer une classe et une matière" /><form className="data-form" onSubmit={saveAssignment}><label>Enseignant<select required value={assignment.teacherId} onChange={event => setAssignment({ ...assignment, teacherId: event.target.value })}><option value="">Choisir</option>{(data.teachers || []).map(item => <option key={item.id} value={item.id}>{item.full_name}</option>)}</select></label><label>Classe<select required value={assignment.classId} onChange={event => setAssignment({ ...assignment, classId: event.target.value, subjectId: '' })}><option value="">Choisir</option>{(data.classes || []).map(item => <option key={item.id} value={item.id}>{item.name} · {item.academic_year}</option>)}</select></label><label>Matière<select required value={assignment.subjectId} onChange={event => setAssignment({ ...assignment, subjectId: event.target.value })}><option value="">Choisir</option>{subjectsForClass(data, assignment.classId).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><button className="button-secondary" disabled={busy}><Check size={16} />Enregistrer l’affectation</button></form></article><article className="surface table-surface"><SectionTitle label="ACCÈS ACTIFS" title={`Enseignants · ${(data.teachers || []).length}`} /><div className="teacher-list">{(data.teachers || []).map(teacher => <div className="teacher-row" key={teacher.id}><div className="avatar avatar-light">{initials(teacher.full_name)}</div><div><strong>{teacher.full_name}</strong><small>{teacher.email}</small></div><span className="status-pill"><span />Actif</span><button className="icon-action danger" onClick={() => window.confirm(`Désactiver l’accès de ${teacher.full_name} ? Les évaluations existantes resteront conservées.`) && onSubmit(`/api/teachers/${teacher.id}`, 'DELETE', {}, 'Accès enseignant désactivé.')} aria-label={`Désactiver ${teacher.full_name}`}><Archive size={16} /></button></div>)}</div><div className="divider" /><SectionTitle label="RÉPARTITION" title={`Affectations · ${(data.assignments || []).length}`} /><div className="table-scroll"><table className="data-table"><thead><tr><th>Enseignant</th><th>Classe</th><th>Matière</th></tr></thead><tbody>{(data.assignments || []).map(item => <tr key={item.id}><td>{item.teacherName}</td><td>{item.className}</td><td>{item.subjectName}</td></tr>)}</tbody></table></div></article></div></>;
}

function GradesPage({ data, user, onSubmit, busy, selectedAssessment, setSelectedAssessment, gradeRows, setGradeRows }) {
  const [form, setForm] = useState(emptyAssessment);
  const [loadedAssessment, setLoadedAssessment] = useState('');
  const assessment = (data.assessments || []).find(item => String(item.id) === String(selectedAssessment));
  const classId = assessment?.classId;
  const loadingRows = Boolean(assessment && String(selectedAssessment) !== loadedAssessment);
  useEffect(() => {
    if (!selectedAssessment || !classId) return;
    let cancelled = false;
    Promise.all([api(`/api/students?classId=${classId}`), api(`/api/grades?assessmentId=${selectedAssessment}`)]).then(([students, grades]) => {
      if (cancelled) return;
      const gradeMap = new Map(grades.data.map(grade => [Number(grade.studentId), grade]));
      setGradeRows(students.data.map(student => ({ studentId: Number(student.id), studentName: student.full_name, matricule: student.matricule, score: gradeMap.get(Number(student.id))?.score ?? '', status: gradeMap.get(Number(student.id))?.status || 'graded', comment: gradeMap.get(Number(student.id))?.comment || '' })));
    }).catch(requestError => { if (!cancelled) setGradeRows([{ error: requestError.message }]); }).finally(() => { if (!cancelled) setLoadedAssessment(String(selectedAssessment)); });
    return () => { cancelled = true; };
  }, [selectedAssessment, classId, setGradeRows]);

  async function createAssessment(event) {
    event.preventDefault();
    const result = await onSubmit('/api/assessments', 'POST', form, 'Évaluation créée.');
    if (result) { setForm(emptyAssessment); setSelectedAssessment(String(result.id)); }
  }
  async function saveGrades() {
    if (!assessment) return;
    const result = await onSubmit(`/api/assessments/${assessment.id}/grades`, 'PUT', { grades: gradeRows.map(row => ({ studentId: row.studentId, score: row.status === 'graded' ? row.score : null, status: row.status, comment: row.comment })) }, 'Notes enregistrées.');
    if (result) {
      const [students, grades] = await Promise.all([api(`/api/students?classId=${assessment.classId}`), api(`/api/grades?assessmentId=${assessment.id}`)]);
      const gradeMap = new Map(grades.data.map(grade => [Number(grade.studentId), grade]));
      setGradeRows(students.data.map(student => ({ studentId: Number(student.id), studentName: student.full_name, matricule: student.matricule, score: gradeMap.get(Number(student.id))?.score ?? '', status: gradeMap.get(Number(student.id))?.status || 'graded', comment: gradeMap.get(Number(student.id))?.comment || '' })));
    }
  }
  return <><PageHeader eyebrow="ÉVALUATIONS & RÉSULTATS" title="Gestion des notes" description="Créez les évaluations, saisissez les notes et publiez-les après vérification." /><div className="grade-layout"><article className="surface form-surface"><SectionTitle label="NOUVELLE ÉVALUATION" title="Paramètres de l’évaluation" /><form className="data-form" onSubmit={createAssessment}><label>Intitulé<input required maxLength={160} value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} placeholder="Ex. Composition de mathématiques" /></label><div className="form-split"><label>Type<input required maxLength={60} value={form.type} onChange={event => setForm({ ...form, type: event.target.value })} /></label><label>Période<input required maxLength={80} value={form.period} onChange={event => setForm({ ...form, period: event.target.value })} placeholder="Trimestre, semestre…" /></label></div><label>Classe<select required value={form.classId} onChange={event => setForm({ ...form, classId: event.target.value, subjectId: '' })}><option value="">Choisir</option>{(data.classes || []).map(item => <option key={item.id} value={item.id}>{item.name} · {item.academic_year}</option>)}</select></label><label>Matière<select required value={form.subjectId} onChange={event => setForm({ ...form, subjectId: event.target.value })}><option value="">Choisir</option>{subjectsForClass(data, form.classId).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>{user.role === 'admin' && <label>Enseignant responsable<select required value={form.teacherId} onChange={event => setForm({ ...form, teacherId: event.target.value })}><option value="">Choisir</option>{(data.teachers || []).map(item => <option key={item.id} value={item.id}>{item.full_name}</option>)}</select></label>}<div className="form-split"><label>Barème de l’évaluation<input type="number" required min="0.01" max="1000" step="0.01" value={form.maxScore} onChange={event => setForm({ ...form, maxScore: event.target.value })} /></label><label>Poids<input type="number" required min="0.01" max="100" step="0.01" value={form.weight} onChange={event => setForm({ ...form, weight: event.target.value })} /></label></div><label>Date<input type="date" value={form.heldOn} onChange={event => setForm({ ...form, heldOn: event.target.value })} /></label><button className="button-primary" disabled={busy}><Plus size={16} />Créer l’évaluation</button></form></article><article className="surface table-surface"><div className="surface-heading"><SectionTitle label="SAISIE & PUBLICATION" title="Carnet de notes" /><label className="select-inline"><span>Évaluation</span><select value={selectedAssessment} onChange={event => setSelectedAssessment(event.target.value)}><option value="">Choisir une évaluation</option>{(data.assessments || []).map(item => <option key={item.id} value={item.id}>{item.className} · {item.subjectName} · {item.title}</option>)}</select></label></div>{assessment && <div className="assessment-summary"><div><strong>{assessment.title}</strong><span>{assessment.className} · {assessment.subjectName} · {assessment.period} · sur {assessment.maxScore}</span></div><span className={`publish-state ${assessment.published ? 'published' : ''}`}>{assessment.published ? 'Publié' : 'Brouillon'}</span></div>}{loadingRows ? <div className="empty-state">Chargement de la classe…</div> : assessment ? <><div className="table-scroll"><table className="data-table grade-table"><thead><tr><th>Étudiant</th><th>Matricule</th><th>Statut</th><th>Note / {assessment.maxScore}</th><th>Observation (facultatif)</th></tr></thead><tbody>{gradeRows.filter(row => !row.error).map((row, index) => <tr key={row.studentId}><td><strong>{row.studentName}</strong></td><td>{row.matricule}</td><td><select aria-label={`Statut de ${row.studentName}`} disabled={Boolean(assessment.published)} value={row.status} onChange={event => setGradeRows(rows => rows.map((item, i) => i === index ? { ...item, status: event.target.value, score: event.target.value === "graded" ? item.score : "" } : item))}><option value="graded">Noté</option><option value="absent">Absent</option><option value="excused">Dispensé</option></select></td><td><input aria-label={`Note de ${row.studentName}`} type="number" min="0" max={assessment.maxScore} step="0.01" disabled={Boolean(assessment.published) || row.status !== 'graded'} value={row.score} onChange={event => setGradeRows(rows => rows.map((item, i) => i === index ? { ...item, score: event.target.value } : item))} /></td><td><input aria-label={`Observation pour ${row.studentName}`} maxLength={500} disabled={Boolean(assessment.published)} value={row.comment} onChange={event => setGradeRows(rows => rows.map((item, i) => i === index ? { ...item, comment: event.target.value } : item))} /></td></tr>)}</tbody></table>{gradeRows[0]?.error && <p className="empty-state">{gradeRows[0].error}</p>}{gradeRows.length === 0 && <EmptyState title="Aucun étudiant dans cette classe" text="Inscrivez les étudiants avant de saisir les notes." />}</div><div className="grade-actions">{!assessment.published && <button className="button-primary" disabled={busy || Boolean(gradeRows[0]?.error)} onClick={saveGrades}><Save size={16} />Enregistrer les notes</button>}<button className={assessment.published ? 'button-secondary' : 'button-quiet'} disabled={busy || (user.role !== 'admin' && assessment.published)} onClick={() => onSubmit(`/api/assessments/${assessment.id}/publish`, 'PATCH', { published: !assessment.published }, assessment.published ? 'Évaluation rouverte.' : 'Résultats publiés.')}><ShieldCheck size={16} />{assessment.published ? 'Rouvrir (administrateur)' : 'Publier les résultats'}</button></div><p className="inline-help">Renseignez une note ou choisissez Absent ou Dispensé pour chaque étudiant. Les notes publiées sont verrouillées.</p></> : <EmptyState title="Choisissez une évaluation" text="Sélectionnez une évaluation existante pour saisir ou consulter ses résultats." />}</article></div></>;
}

function ResultsPage({ grades }) {
  return <><PageHeader eyebrow="PORTAIL ÉTUDIANT" title="Mes résultats" description="Seules les évaluations publiées par l’établissement apparaissent ici." /><article className="surface table-surface"><div className="table-scroll"><table className="data-table"><thead><tr><th>Période</th><th>Matière</th><th>Évaluation</th><th>Résultat</th><th>Barème</th><th>Observation</th></tr></thead><tbody>{grades.map(row => <tr key={row.id}><td>{row.period}</td><td><strong>{row.subjectName}</strong></td><td>{row.title}</td><td><strong>{row.status === 'absent' ? 'Absent' : row.status === 'excused' ? 'Dispensé' : row.score}</strong></td><td>{row.maxScore}</td><td>{row.comment || '—'}</td></tr>)}</tbody></table>{grades.length === 0 && <EmptyState title="Aucun résultat publié" text="Les évaluations seront visibles après leur publication par l’établissement." />}</div></article></>;
}

function SettingsPage({ settings, onSubmit, busy }) {
  const [scale, setScale] = useState(settings.grading_scale || '');
  async function save(event) { event.preventDefault(); await onSubmit('/api/settings/grading-scale', 'PUT', { scale }, 'Barème enregistré.'); }
  return <><PageHeader eyebrow="RÈGLES DE L’ÉTABLISSEMENT" title="Paramètres académiques" description="Définissez les règles avant de communiquer des moyennes ou des résultats officiels." /><div className="settings-layout"><article className="surface form-surface"><SectionTitle label="NOTATION" title="Barème général" /><p className="body-copy">Aucun calcul officiel n’est imposé par défaut. Choisissez ici l’échelle utilisée par votre établissement. Chaque évaluation garde également son propre barème.</p><form className="data-form" onSubmit={save}><label>Maximum général<input type="number" required min="0.01" max="1000" step="0.01" value={scale} onChange={event => setScale(event.target.value)} placeholder="À définir par l’administrateur" /></label><button className="button-primary" disabled={busy}><Save size={16} />Enregistrer le barème</button></form><div className="notice-card compact"><ShieldCheck size={17} /><p><strong>Coefficients et périodes</strong><span>Les coefficients des matières, poids des évaluations et périodes se règlent dans leurs modules respectifs.</span></p></div></article><article className="surface form-surface"><SectionTitle label="ACCÈS & DONNÉES" title="Principes de sécurité" /><ul className="security-list"><li>Les comptes sont créés par l’administrateur; aucun formulaire d’inscription public n’est ouvert.</li><li>Les enseignants n’accèdent qu’aux classes et matières qui leur sont affectées.</li><li>Les élèves ne voient que leurs résultats publiés.</li><li>La désactivation d’un dossier conserve l’historique et les notes.</li><li>Les changements importants sont consignés dans le journal d’activité.</li></ul></article></div></>;
}

function AuditPage({ audit, security }) {
  return <><PageHeader eyebrow="CONTRÔLE & TRAÇABILITÉ" title="Journal d’activité" description="Suivez les connexions et les opérations qui modifient les dossiers ou les résultats." /><div className="audit-layout"><article className="surface table-surface"><SectionTitle label="MODIFICATIONS" title={`Historique administratif · ${audit.length}`} /><div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Compte</th><th>Action</th><th>Objet</th><th>IP observée</th></tr></thead><tbody>{audit.map(item => <tr key={item.id}><td>{formatDate(item.createdAt)}</td><td>{item.actor || 'Compte désactivé'}</td><td><span className="code-tag">{item.action}</span></td><td>{item.entity}{item.entityId ? ` #${item.entityId}` : ''}</td><td>{item.sourceIp || '—'}</td></tr>)}</tbody></table>{audit.length === 0 && <EmptyState title="Journal vide" text="Les actions administratives apparaîtront ici." />}</div></article><article className="surface table-surface"><SectionTitle label="ACCÈS AU SITE" title={`Connexions récentes · ${security.length}`} /><div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Événement</th><th>Compte</th><th>IP observée</th></tr></thead><tbody>{security.map(item => <tr key={item.id}><td>{formatDate(item.createdAt)}</td><td>{item.type}</td><td>{item.email || '—'}</td><td>{item.sourceIp || '—'}</td></tr>)}</tbody></table>{security.length === 0 && <EmptyState title="Aucune connexion enregistrée" text="Les ouvertures de session et échecs de connexion seront consignés ici." />}</div></article></div><p className="inline-help">Les adresses IP peuvent représenter un proxy, un VPN ou un réseau partagé. Elles ne donnent pas à elles seules une identité ou une position certaine.</p></>;
}

function PageHeader({ eyebrow, title, description, action }) { return <div className="page-heading"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p>{description}</p></div>{action}</div>; }
function SectionTitle({ label, title }) { return <div className="surface-heading"><div><p className="eyebrow">{label}</p><h2>{title}</h2></div></div>; }
function EmptyState({ title, text }) { return <div className="empty-state"><span className="empty-icon"><BookOpen size={20} /></span><strong>{title}</strong><p>{text}</p></div>; }
function initials(name = '') { return name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'EG'; }
function roleLabel(role) { return ({ admin: 'Administration', teacher: 'Enseignant', student: 'Étudiant' })[role] || role; }
function formatDate(value) { if (!value) return '—'; const date = new Date(value); return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }); }

export default App;
