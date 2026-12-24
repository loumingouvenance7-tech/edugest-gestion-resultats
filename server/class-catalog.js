export function registerClassCatalog(app,db,authenticate,requireRole,fail,audit) {
  const admin=[authenticate,requireRole('admin')];
  const valid=id=>Number.isSafeInteger(Number(id)) && Number(id)>0;
  app.get('/api/classes/:id/curriculum',...admin,async(req,res)=>{
    if(!valid(req.params.id)) return fail(res,400,'Classe invalide.');
    const [rows]=await db.execute(`SELECT s.id,s.name,cs.coefficient,p.description,p.topics,p.published
      FROM class_subjects cs JOIN subjects s ON s.id=cs.subject_id
      LEFT JOIN class_subject_programs p ON p.class_id=cs.class_id AND p.subject_id=cs.subject_id
      WHERE cs.class_id=? AND s.active=1 ORDER BY cs.sort_order,s.name`,[req.params.id]);
    return res.json({success:true,data:rows});
  });
  app.put('/api/classes/:id/subjects/:subjectId/program',...admin,async(req,res)=>{
    const id=Number(req.params.id), subjectId=Number(req.params.subjectId);
    const description=typeof req.body?.description==='string'?req.body.description.trim():'';
    const topics=typeof req.body?.topics==='string'?req.body.topics.trim():'';
    const published=req.body?.published===true;
    if(!valid(id)||!valid(subjectId)||description.length>4000||topics.length>12000||(published&&(!description||!topics)))
      return fail(res,400,'Programme invalide.');
    const [links]=await db.execute('SELECT subject_id FROM class_subjects WHERE class_id=? AND subject_id=?',[id,subjectId]);
    if(!links.length) return fail(res,404,'Matière absente de cette classe.');
    await db.execute(`INSERT INTO class_subject_programs (class_id,subject_id,description,topics,published)
      VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE description=VALUES(description),topics=VALUES(topics),published=VALUES(published)`,
      [id,subjectId,description,topics,published?1:0]);
    await audit(req,'update','class_subject_programs',id,{subjectId,published});
    return res.json({success:true});
  });
  app.get('/api/classes/:id/coefficients',...admin,async(req,res)=>{
    if(!valid(req.params.id)) return fail(res,400,'Classe invalide.');
    const [rows]=await db.execute(`SELECT s.id,s.name,cs.coefficient FROM class_subjects cs
      JOIN subjects s ON s.id=cs.subject_id JOIN classes c ON c.id=cs.class_id
      WHERE c.id=? AND c.cycle IN ('Collège','Lycée') AND s.active=1 ORDER BY cs.sort_order,s.name`,[req.params.id]);
    return res.json({success:true,data:rows});
  });
  app.put('/api/classes/:id/coefficients',...admin,async(req,res)=>{
    const id=Number(req.params.id), rows=req.body?.subjects;
    if(!valid(id)||!Array.isArray(rows)||!rows.length||rows.length>500 ||
      rows.some(r=>!valid(r.id)||!Number.isFinite(Number(r.coefficient))||Number(r.coefficient)<=0||Number(r.coefficient)>100) ||
      new Set(rows.map(r=>Number(r.id))).size!==rows.length) return fail(res,400,'Coefficients invalides.');
    const c=await db.getConnection();
    try {
      await c.beginTransaction();
      const [classes]=await c.execute("SELECT id FROM classes WHERE id=? AND cycle IN ('Collège','Lycée') FOR UPDATE",[id]);
      if(!classes.length) {await c.rollback();return fail(res,400,'Classe hors collège et lycée.');}
      const [links]=await c.execute('SELECT subject_id FROM class_subjects WHERE class_id=?',[id]);
      const allowed=new Set(links.map(r=>Number(r.subject_id)));
      if(rows.some(r=>!allowed.has(Number(r.id)))) {await c.rollback();return fail(res,400,'Matière absente de cette classe.');}
      for(const r of rows) await c.execute('UPDATE class_subjects SET coefficient=? WHERE class_id=? AND subject_id=?',[Number(r.coefficient),id,Number(r.id)]);
      await c.commit();
    } catch(error) {await c.rollback();throw error;} finally {c.release();}
    await audit(req,'update','class_coefficients',id,{count:rows.length});
    return res.json({success:true});
  });
  app.post('/api/classes/:id/subjects',...admin,async(req,res)=>{
    const id=Number(req.params.id), subjectId=Number(req.body?.subjectId);
    if(!valid(id)||!valid(subjectId)) return fail(res,400,'Classe ou matière invalide.');
    const c=await db.getConnection();
    try {
      await c.beginTransaction();
      const [classes]=await c.execute('SELECT id,cycle FROM classes WHERE id=? AND active=1 FOR UPDATE',[id]);
      const [subjects]=await c.execute('SELECT id FROM subjects WHERE id=? AND active=1',[subjectId]);
      if(!classes.length||!subjects.length) {await c.rollback();return fail(res,404,'Classe ou matière introuvable.');}
      const [links]=await c.execute('SELECT subject_id FROM class_subjects WHERE class_id=? AND subject_id=?',[id,subjectId]);
      if(links.length) {await c.rollback();return fail(res,409,'Cette matière est déjà associée.');}
      const [[{position}]]=await c.execute('SELECT COALESCE(MAX(sort_order),0)+1 AS position FROM class_subjects WHERE class_id=?',[id]);
      const coefficient=['Collège','Lycée'].includes(classes[0].cycle)?1:null;
      await c.execute('INSERT INTO class_subjects (class_id,subject_id,sort_order,coefficient) VALUES (?,?,?,?)',[id,subjectId,position,coefficient]);
      await c.execute("INSERT IGNORE INTO catalog_classes (class_id,sort_order,source_status) SELECT ?,COALESCE(MAX(sort_order),0)+1,'Programme de l’établissement' FROM catalog_classes",[id]);
      await c.commit();
    } catch(error) {await c.rollback();throw error;} finally {c.release();}
    await audit(req,'create','class_subjects',id,{subjectId});
    return res.json({success:true});
  });
}
