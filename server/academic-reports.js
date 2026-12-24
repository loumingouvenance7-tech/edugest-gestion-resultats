export function registerAcademicReports(app, db, authenticate, requireRole, fail, audit) {
  app.put('/api/settings/academic-policy', authenticate, requireRole('admin'), async (req, res) => {
    const enabled = req.body?.enabled === true;
    const absencePolicy = req.body?.absencePolicy;
    if (enabled && !['exclude', 'zero'].includes(absencePolicy)) return fail(res, 400, 'Choisissez le traitement des absences.');
    const policy = JSON.stringify(enabled ? { method: 'weighted_normalized', absencePolicy } : { enabled: false });
    await db.execute("INSERT INTO app_settings (setting_key,setting_value,updated_by) VALUES ('grading_policy',?,?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value),updated_by=VALUES(updated_by)", [policy, req.user.id]);
    await audit(req, 'update', 'app_settings', null, { setting: 'grading_policy' });
    return res.json({ success: true });
  });

  app.get('/api/results/summary', authenticate, requireRole('admin', 'student'), async (req, res) => {
    const [settings] = await db.execute("SELECT setting_key,setting_value FROM app_settings WHERE setting_key IN ('grading_scale','grading_policy')");
    const values = Object.fromEntries(settings.map(row => [row.setting_key, row.setting_value]));
    let policy = {};
    try { policy = JSON.parse(values.grading_policy || '{}'); } catch { /* configuration incomplète */ }
    const scale = Number(values.grading_scale);
    if (!(scale > 0) || policy.method !== 'weighted_normalized' || !['exclude', 'zero'].includes(policy.absencePolicy)) {
      return res.json({ success: true, configured: false, data: [] });
    }
    const params = [policy.absencePolicy === 'zero' ? 1 : 0];
    let filter = '';
    if (req.user.role === 'student') {
      filter = ' AND s.user_id=?';
      params.push(req.user.id);
    } else {
      const classId = Number(req.query.classId);
      if (!Number.isSafeInteger(classId) || classId < 1) return fail(res, 400, 'Choisissez une classe.');
      filter = ' AND s.class_id=?';
      params.push(classId);
    }
    const [rows] = await db.execute(`
      SELECT s.id AS studentId,s.full_name AS studentName,s.matricule,c.name AS className,
             c.academic_year AS academicYear,c.cycle AS cycle,a.period,sub.id AS subjectId,sub.name AS subjectName,CASE WHEN c.cycle IN ('Collège','Lycée') THEN COALESCE(cs.coefficient,sub.coefficient) ELSE 1 END AS coefficient,
             SUM(CASE WHEN g.result_status='graded' AND g.score IS NOT NULL THEN g.score / a.max_score * a.weight ELSE 0 END) AS points,
             SUM(CASE WHEN (g.result_status='graded' AND g.score IS NOT NULL) OR (g.result_status='absent' AND ?=1) THEN a.weight ELSE 0 END) AS weights,
             SUM(g.result_status='absent') AS absences, SUM(g.result_status='excused') AS excused
      FROM grades g JOIN assessments a ON a.id=g.assessment_id
      JOIN students s ON s.id=g.student_id AND s.class_id=a.class_id
      JOIN classes c ON c.id=s.class_id JOIN subjects sub ON sub.id=a.subject_id
      LEFT JOIN class_subjects cs ON cs.class_id=c.id AND cs.subject_id=sub.id
      WHERE a.published=1 AND s.active=1 AND a.max_score>0 ${filter}
      GROUP BY s.id,s.full_name,s.matricule,c.name,c.academic_year,a.period,sub.id,sub.name,sub.coefficient,c.cycle,cs.coefficient
      ORDER BY s.full_name,a.period,sub.name`, params);
    const groups = new Map();
    for (const row of rows) {
      const key = `${row.studentId}:${row.period}`;
      if (!groups.has(key)) groups.set(key, { studentId: row.studentId, studentName: row.studentName, matricule: row.matricule, className: row.className, academicYear: row.academicYear, usesCoefficients: ['Collège','Lycée'].includes(row.cycle), period: row.period, subjects: [], total: 0, coefficients: 0 });
      const group = groups.get(key);
      const average = Number(row.weights) > 0 ? Number(row.points) / Number(row.weights) * scale : null;
      const coefficient = Number(row.coefficient);
      group.subjects.push({ id: row.subjectId, name: row.subjectName, coefficient, average, absences: Number(row.absences), excused: Number(row.excused) });
      if (average !== null && coefficient > 0) { group.total += average * coefficient; group.coefficients += coefficient; }
    }
    const data = [...groups.values()].map(({ total, coefficients, ...group }) => ({ ...group, average: coefficients ? total / coefficients : null }));
    return res.json({ success: true, configured: true, scale, absencePolicy: policy.absencePolicy, data });
  });
}
