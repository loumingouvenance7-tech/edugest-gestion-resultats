export function registerPublicPrograms(app, db, authenticate, requireRole, fail, audit) {
  app.get('/api/public/catalog', async (_req, res) => {
    const [rows] = await db.query(`SELECT c.id,c.name,c.cycle,c.academic_year,cc.source_status,s.id AS subject_id,s.name AS subject,cs.coefficient,p.description,p.topics
      FROM catalog_classes cc JOIN classes c ON c.id=cc.class_id
      LEFT JOIN class_subjects cs ON cs.class_id=c.id LEFT JOIN subjects s ON s.id=cs.subject_id AND s.active=1 LEFT JOIN class_subject_programs p ON p.class_id=c.id AND p.subject_id=s.id AND p.published=1
      WHERE c.active=1 ORDER BY c.academic_year DESC,cc.sort_order,c.id,cs.sort_order,s.name`);
    const classes = new Map();
    for (const row of rows) {
      if (!classes.has(row.id)) classes.set(row.id, { id: row.id, name: row.name, cycle: row.cycle, academicYear: row.academic_year, status: row.source_status, subjects: [] });
      if (row.subject) classes.get(row.id).subjects.push({ id: row.subject_id, name: row.subject, coefficient: row.coefficient === null ? null : Number(row.coefficient), description: row.description || '', topics: row.topics || '' });
    }
    return res.json({ success: true, data: [...classes.values()] });
  });

  app.get('/api/public/programs', async (_req, res) => {
    const [rows] = await db.execute(`SELECT s.id,s.code,s.name,p.description,p.topics,c.name AS className,c.academic_year AS academicYear
      FROM subject_programs p JOIN subjects s ON s.id=p.subject_id
      LEFT JOIN teacher_assignments ta ON ta.subject_id=s.id
      LEFT JOIN classes c ON c.id=ta.class_id AND c.active=1
      WHERE p.published=1 AND s.active=1 ORDER BY s.name,c.academic_year,c.name`);
    const programs = new Map();
    for (const row of rows) {
      if (!programs.has(row.id)) programs.set(row.id, { id: row.id, code: row.code, name: row.name, description: row.description, topics: row.topics.split('\n').filter(Boolean), classes: [] });
      const program = programs.get(row.id);
      if (row.className && !program.classes.some(item => item.name === row.className && item.academicYear === row.academicYear)) program.classes.push({ name: row.className, academicYear: row.academicYear });
    }
    return res.json({ success: true, data: [...programs.values()] });
  });

  app.get('/api/subjects/:id/program', authenticate, requireRole('admin'), async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return fail(res, 400, 'Matière invalide.');
    const [rows] = await db.execute('SELECT s.id,p.description,p.topics,p.published FROM subjects s LEFT JOIN subject_programs p ON p.subject_id=s.id WHERE s.id=? AND s.active=1', [id]);
    if (!rows.length) return fail(res, 404, 'Matière introuvable.');
    return res.json({ success: true, data: { description: rows[0].description || '', topics: rows[0].topics || '', published: Boolean(rows[0].published) } });
  });

  app.put('/api/subjects/:id/program', authenticate, requireRole('admin'), async (req, res) => {
    const id = Number(req.params.id);
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const topics = typeof req.body?.topics === 'string' ? req.body.topics.split(/\r?\n/).map(line => line.trim()).filter(Boolean).join('\n') : '';
    const published = req.body?.published === true;
    if (!Number.isSafeInteger(id) || id < 1 || description.length > 4000 || topics.length > 12000 || (published && (!description || !topics))) return fail(res, 400, 'Renseignez une description et au moins un chapitre avant publication.');
    const [subjects] = await db.execute('SELECT id FROM subjects WHERE id=? AND active=1', [id]);
    if (!subjects.length) return fail(res, 404, 'Matière introuvable.');
    await db.execute('INSERT INTO subject_programs (subject_id,description,topics,published) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE description=VALUES(description),topics=VALUES(topics),published=VALUES(published)', [id, description, topics, published ? 1 : 0]);
    await audit(req, 'update', 'subject_programs', id, { published });
    return res.json({ success: true });
  });
}
