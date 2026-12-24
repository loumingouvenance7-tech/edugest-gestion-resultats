export function registerManagement(app,db,authenticate,requireRole,fail,audit) {
  const admin=[authenticate,requireRole('admin')];
  const staff=[authenticate,requireRole('admin','teacher')];
  const id=v=>Number.isSafeInteger(Number(v))&&Number(v)>0;
  const text=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
  const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
  const month=v=>typeof v==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(v);
  const money=(v,zero=false)=>v!==''&&v!==null&&v!==undefined&&Number.isFinite(Number(v))&&Number(v)<10000000000&&(zero?Number(v)>=0:Number(v)>0);
  const methods=['cash','mobile','transfer','cheque','card','other'];
  app.get('/api/management/schools',...admin,async(_req,res)=>{
    const [schools]=await db.query('SELECT id,name,address,contact,currency,logo FROM schools ORDER BY id');
    const [links]=await db.query('SELECT class_id AS classId,school_id AS schoolId FROM school_classes');
    return res.json({success:true,schools,links});
  });
  app.post('/api/management/schools',...admin,async(req,res)=>saveSchool(req,res,null));
  app.put('/api/management/schools/:id',...admin,async(req,res)=>saveSchool(req,res,req.params.id));
  async function saveSchool(req,res,schoolId) {
    const name=text(req.body?.name,180), address=text(req.body?.address,255), contact=text(req.body?.contact,160);
    const currency=text(req.body?.currency,3).toUpperCase(), logo=req.body?.logo||null;
    if(!name||!/^[A-Z]{3}$/.test(currency)||(logo&&(!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(logo)||logo.length>110000)))
      return fail(res,400,'Nom, devise ou logo invalide.');
    if(schoolId!==null) {
      if(!id(schoolId)) return fail(res,400,'Établissement invalide.');
      const [r]=await db.execute('UPDATE schools SET name=?,address=?,contact=?,currency=?,logo=? WHERE id=?',[name,address,contact,currency,logo,schoolId]);
      if(!r.affectedRows) return fail(res,404,'Établissement introuvable.');
    } else {
      const [r]=await db.execute('INSERT INTO schools (name,address,contact,currency,logo) VALUES (?,?,?,?,?)',[name,address,contact,currency,logo]);
      schoolId=r.insertId;
    }
    await audit(req,'save','schools',Number(schoolId));
    return res.json({success:true,id:Number(schoolId)});
  }
  app.put('/api/management/classes/:id/school',...admin,async(req,res)=>{
    const classId=Number(req.params.id),schoolId=Number(req.body?.schoolId);
    if(!id(classId)||!id(schoolId)) return fail(res,400,'Sélection invalide.');
    const [[c]]=await db.execute('SELECT id FROM classes WHERE id=?',[classId]);
    const [[s]]=await db.execute('SELECT id FROM schools WHERE id=?',[schoolId]);
    if(!c||!s) return fail(res,404,'Classe ou établissement introuvable.');
    await db.execute('INSERT INTO school_classes (class_id,school_id) VALUES (?,?) ON DUPLICATE KEY UPDATE school_id=VALUES(school_id)',[classId,schoolId]);
    await audit(req,'update','school_classes',classId,{schoolId});
    return res.json({success:true});
  });
  app.put('/api/management/school-classes',...admin,async(req,res)=>{
    const schoolId=Number(req.body?.schoolId),ids=req.body?.classIds;
    if(!id(schoolId)||!Array.isArray(ids)||!ids.length||ids.length>1000||ids.some(v=>!id(v))) return fail(res,400,'Sélection invalide.');
    const unique=[...new Set(ids.map(Number))];
    const [[school]]=await db.execute('SELECT id FROM schools WHERE id=?',[schoolId]);
    const [classes]=await db.query('SELECT id FROM classes WHERE active=1 AND id IN (?)',[unique]);
    if(!school||classes.length!==unique.length) return fail(res,404,'Établissement ou classe introuvable.');
    await db.query('INSERT INTO school_classes (class_id,school_id) VALUES ? ON DUPLICATE KEY UPDATE school_id=VALUES(school_id)',
      [unique.map(classId=>[classId,schoolId])]);
    await audit(req,'update','school_classes',schoolId,{count:unique.length});
    return res.json({success:true});
  });
  app.post('/api/management/enrollments',...admin,async(req,res)=>{
    const b=req.body||{},classId=Number(b.classId),name=text(b.fullName,160),matricule=text(b.matricule,50);
    if(!id(classId)||!name||!matricule||!date(b.enrolledOn)||!money(b.registrationFee,true)||!money(b.monthlyFee,true))
      return fail(res,400,'Renseignez la classe, l’identité, la date et les frais.');
    const [[c]]=await db.execute('SELECT id FROM classes WHERE id=? AND active=1',[classId]);
    if(!c) return fail(res,404,'Classe introuvable.');
    const connection=await db.getConnection();
    try {
      await connection.beginTransaction();
      const [[student]]=await connection.execute('SELECT id,class_id,full_name FROM students WHERE matricule=? LIMIT 1',[matricule]);
      if(student&&Number(student.class_id)!==classId) {await connection.rollback();return fail(res,409,'Ce matricule appartient déjà à une autre classe.');}
      let studentId=student?.id;
      if(!studentId) {
        const [created]=await connection.execute('INSERT INTO students (class_id,matricule,full_name) VALUES (?,?,?)',[classId,matricule,name]);
        studentId=created.insertId;
      }
      const [r]=await connection.execute('INSERT INTO enrollments (class_id,student_id,matricule,full_name,enrolled_on,registration_fee,monthly_fee,created_by) VALUES (?,?,?,?,?,?,?,?)',
        [classId,studentId,matricule,student?.full_name||name,b.enrolledOn,Number(b.registrationFee),Number(b.monthlyFee),req.user.id]);
      await connection.commit();
      await audit(req,'create','enrollments',r.insertId);
      return res.status(201).json({success:true,id:r.insertId});
    } catch(error) {await connection.rollback();if(error.code==='ER_DUP_ENTRY') return fail(res,409,'Ce matricule est déjà enregistré.'); throw error;}
    finally {connection.release();}
  });
  app.patch('/api/management/enrollments/:id/status',...admin,async(req,res)=>{
    if(!id(req.params.id)||!['enrolled','withdrawn'].includes(req.body?.status)) return fail(res,400,'Statut invalide.');
    const [r]=await db.execute('UPDATE enrollments SET status=? WHERE id=?',[req.body.status,req.params.id]);
    if(!r.affectedRows) return fail(res,404,'Inscription introuvable.');
    await audit(req,'update','enrollments',Number(req.params.id),{status:req.body.status});
    return res.json({success:true});
  });
  app.post('/api/management/payments',...admin,async(req,res)=>{
    const b=req.body||{}, enrollmentId=Number(b.enrollmentId);
    if(!id(enrollmentId)||!['registration','monthly'].includes(b.kind)||!methods.includes(b.method)||!money(b.amount)||!date(b.paidOn)||(b.kind==='monthly'&&!month(b.month)))
      return fail(res,400,'Paiement invalide.');
    const [[e]]=await db.execute('SELECT id FROM enrollments WHERE id=?',[enrollmentId]);
    if(!e) return fail(res,404,'Inscription introuvable.');
    const [r]=await db.execute('INSERT INTO enrollment_payments (enrollment_id,kind,payment_month,amount,method,paid_on,reference,recorded_by) VALUES (?,?,?,?,?,?,?,?)',
      [enrollmentId,b.kind,b.kind==='monthly'?b.month:null,Number(b.amount),b.method,b.paidOn,text(b.reference,100),req.user.id]);
    await audit(req,'create','enrollment_payments',r.insertId,{enrollmentId});
    return res.status(201).json({success:true,id:r.insertId});
  });
  app.post('/api/management/payments/:id/void',...admin,async(req,res)=>{
    const reason=text(req.body?.reason,255);
    if(!id(req.params.id)||!reason) return fail(res,400,'Indiquez le motif de correction.');
    const [r]=await db.execute('UPDATE enrollment_payments SET void_reason=?,voided_at=CURRENT_TIMESTAMP WHERE id=? AND voided_at IS NULL',[reason,req.params.id]);
    if(!r.affectedRows) return fail(res,404,'Paiement introuvable ou déjà annulé.');
    await audit(req,'void','enrollment_payments',Number(req.params.id));
    return res.json({success:true});
  });
  app.get('/api/management/enrollments',...admin,async(req,res)=>{
    const classId=Number(req.query.classId)||0, selectedMonth=req.query.month;
    if(selectedMonth&&!month(selectedMonth)) return fail(res,400,'Mois invalide.');
    const [rows]=await db.execute(`SELECT e.id,e.class_id AS classId,e.matricule,e.full_name AS fullName,DATE_FORMAT(e.enrolled_on,'%Y-%m-%d') AS enrolledOn,
      e.registration_fee AS registrationFee,e.monthly_fee AS monthlyFee,e.status,c.name AS className,c.cycle,c.academic_year AS academicYear,
      sc.school_id AS schoolId,sch.currency FROM enrollments e JOIN classes c ON c.id=e.class_id
      LEFT JOIN school_classes sc ON sc.class_id=c.id LEFT JOIN schools sch ON sch.id=sc.school_id
      WHERE (?=0 OR c.id=?) ORDER BY c.cycle,c.name,e.full_name`,[classId,classId]);
    const [payments]=await db.execute(`SELECT p.id,p.enrollment_id AS enrollmentId,p.kind,p.payment_month AS month,p.amount,p.method,
      DATE_FORMAT(p.paid_on,'%Y-%m-%d') AS paidOn,p.reference,p.void_reason AS voidReason,p.voided_at AS voidedAt
      FROM enrollment_payments p JOIN enrollments e ON e.id=p.enrollment_id
      WHERE (?=0 OR e.class_id=?) ORDER BY p.paid_on DESC,p.id DESC`,[classId,classId]);
    const byId=new Map(rows.map(r=>[r.id,{...r,payments:[],registrationPaid:0,monthlyPaid:0}]));
    for(const p of payments) {
      const row=byId.get(p.enrollmentId); if(!row) continue;
      row.payments.push(p);
      if(!p.voidedAt&&p.kind==='registration') row.registrationPaid+=Number(p.amount);
      if(!p.voidedAt&&p.kind==='monthly'&&p.month===selectedMonth) row.monthlyPaid+=Number(p.amount);
    }
    return res.json({success:true,data:[...byId.values()],month:selectedMonth||null});
  });
  app.get('/api/management/lesson-progress',...staff,async(req,res)=>{
    const classId=Number(req.query.classId)||0;
    const teacher=req.user.role==='teacher'?req.user.id:0;
    const [rows]=await db.execute(`SELECT l.id,l.class_id AS classId,l.subject_id AS subjectId,DATE_FORMAT(l.lesson_date,'%Y-%m-%d') AS lessonDate,
      l.period,l.topic,l.status,l.notes,c.name AS className,c.cycle,s.name AS subjectName,u.full_name AS teacherName
      FROM lesson_progress l JOIN classes c ON c.id=l.class_id JOIN subjects s ON s.id=l.subject_id
      JOIN users u ON u.id=l.teacher_id WHERE (?=0 OR l.class_id=?) AND (?=0 OR l.teacher_id=?)
      ORDER BY l.lesson_date DESC,l.id DESC LIMIT 2000`,[classId,classId,teacher,teacher]);
    return res.json({success:true,data:rows});
  });
  app.post('/api/management/lesson-progress',...staff,async(req,res)=>{
    const b=req.body||{},classId=Number(b.classId),subjectId=Number(b.subjectId),teacherId=req.user.role==='teacher'?req.user.id:Number(b.teacherId);
    const topic=text(b.topic,255),period=text(b.period,80),notes=text(b.notes,5000);
    if(!id(classId)||!id(subjectId)||!id(teacherId)||!date(b.lessonDate)||!topic||!period||!['planned','started','completed'].includes(b.status))
      return fail(res,400,'Séance invalide.');
    const [[assignment]]=await db.execute('SELECT id FROM teacher_assignments WHERE class_id=? AND subject_id=? AND teacher_id=?',[classId,subjectId,teacherId]);
    if(!assignment) return fail(res,400,'Cet enseignant doit être affecté à cette classe et matière.');
    const [r]=await db.execute('INSERT INTO lesson_progress (class_id,subject_id,teacher_id,lesson_date,period,topic,status,notes) VALUES (?,?,?,?,?,?,?,?)',
      [classId,subjectId,teacherId,b.lessonDate,period,topic,b.status,notes]);
    await audit(req,'create','lesson_progress',r.insertId,{classId,subjectId});
    return res.status(201).json({success:true,id:r.insertId});
  });
  app.patch('/api/management/lesson-progress/:id',...staff,async(req,res)=>{
    const b=req.body||{};
    if(!id(req.params.id)||!['planned','started','completed'].includes(b.status)) return fail(res,400,'Séance invalide.');
    const [r]=await db.execute('UPDATE lesson_progress SET status=?,notes=? WHERE id=? AND (?=1 OR teacher_id=?)',
      [b.status,text(b.notes,5000),req.params.id,req.user.role==='admin'?1:0,req.user.id]);
    if(!r.affectedRows) return fail(res,404,'Séance introuvable.');
    await audit(req,'update','lesson_progress',Number(req.params.id),{status:b.status});
    return res.json({success:true});
  });
  app.get('/api/management/overview',...admin,async(req,res)=>{
    const classId=Number(req.query.classId)||0;
    const [rows]=await db.execute(`SELECT c.id AS classId,c.name AS className,c.cycle,s.id AS subjectId,s.name AS subjectName,
      p.topics,p.published,COUNT(DISTINCT l.id) AS sessions,
      COUNT(DISTINCT CASE WHEN l.status='completed' THEN l.id END) AS completed,
      COUNT(DISTINCT a.id) AS assessments,COUNT(DISTINCT CASE WHEN a.published=1 THEN a.id END) AS publishedAssessments
      FROM classes c JOIN class_subjects cs ON cs.class_id=c.id JOIN subjects s ON s.id=cs.subject_id
      LEFT JOIN class_subject_programs p ON p.class_id=c.id AND p.subject_id=s.id
      LEFT JOIN lesson_progress l ON l.class_id=c.id AND l.subject_id=s.id
      LEFT JOIN assessments a ON a.class_id=c.id AND a.subject_id=s.id
      WHERE c.active=1 AND (?=0 OR c.id=?) GROUP BY c.id,c.name,c.cycle,s.id,s.name,p.topics,p.published,cs.sort_order
      ORDER BY c.cycle,c.name,cs.sort_order`,[classId,classId]);
    const [activity]=await db.execute(`SELECT l.id,l.action,l.entity,l.created_at AS createdAt,u.full_name AS actor
      FROM audit_logs l JOIN users u ON u.id=l.actor_id WHERE u.role='teacher' ORDER BY l.id DESC LIMIT 250`);
    return res.json({success:true,data:rows,activity});
  });
  app.get('/api/management/bulletin',...admin,async(req,res)=>{
    const classId=Number(req.query.classId),subjectId=Number(req.query.subjectId)||0,studentId=Number(req.query.studentId)||0;
    const period=text(req.query.period,80),scale=Number(req.query.scale);
    if(!id(classId)||!period||!Number.isFinite(scale)||scale<=0||scale>1000) return fail(res,400,'Classe, période et barème requis.');
    const [[classe]]=await db.execute(`SELECT c.id,c.name,c.cycle,c.academic_year AS academicYear,
      sch.name AS schoolName,sch.address,sch.contact,sch.logo FROM classes c
      LEFT JOIN school_classes sc ON sc.class_id=c.id LEFT JOIN schools sch ON sch.id=sc.school_id WHERE c.id=?`,[classId]);
    if(!classe) return fail(res,404,'Classe introuvable.');
    const [subjects]=await db.execute(`SELECT s.id,s.name,CASE WHEN c.cycle IN ('Collège','Lycée') THEN COALESCE(cs.coefficient,1) ELSE 1 END AS coefficient
      FROM class_subjects cs JOIN subjects s ON s.id=cs.subject_id JOIN classes c ON c.id=cs.class_id
      WHERE cs.class_id=? AND (?=0 OR s.id=?) ORDER BY cs.sort_order,s.name`,[classId,subjectId,subjectId]);
    const [students]=await db.execute('SELECT id,full_name AS fullName,matricule FROM students WHERE class_id=? AND active=1 AND (?=0 OR id=?) ORDER BY full_name',[classId,studentId,studentId]);
    const [assessments]=await db.execute(`SELECT a.id,a.subject_id AS subjectId,a.title,a.max_score AS maxScore,a.weight,DATE_FORMAT(a.held_on,'%Y-%m-%d') AS heldOn,
      g.student_id AS studentId,g.score,g.result_status AS status,g.comment FROM assessments a
      LEFT JOIN grades g ON g.assessment_id=a.id WHERE a.class_id=? AND a.period=? AND a.published=1 AND (?=0 OR a.subject_id=?)
      ORDER BY a.held_on,a.id`,[classId,period,subjectId,subjectId]);
    const [setting]=await db.execute("SELECT setting_value FROM app_settings WHERE setting_key='grading_policy'");
    let policy={}; try {policy=JSON.parse(setting[0]?.setting_value||'{}');} catch {}
    const countAbsent=policy.absencePolicy==='zero';
    const subjectsAssessments=new Map(), grades=new Map();
    for(const a of assessments) {
      if(!subjectsAssessments.has(a.subjectId)) subjectsAssessments.set(a.subjectId,new Map());
      subjectsAssessments.get(a.subjectId).set(a.id,a);
      if(a.studentId!=null) grades.set(a.id+':'+a.studentId,a);
    }
    const data=students.map(student=>{
      let total=0,coefficients=0;
      const results=subjects.map(s=>{
        const all=[...(subjectsAssessments.get(s.id)?.values()||[])];
        const entries=all.map(a=>{
          const grade=grades.get(a.id+':'+student.id);
          return {title:a.title,maxScore:Number(a.maxScore),weight:Number(a.weight),heldOn:a.heldOn,
            score:grade?.score==null?null:Number(grade.score),status:grade?.status||'pending',comment:grade?.comment||''};
        });
        const counted=entries.filter(e=>e.status==='graded'&&e.score!==null || countAbsent&&e.status==='absent');
        const weights=counted.reduce((n,e)=>n+e.weight,0);
        const average=weights?counted.reduce((n,e)=>n+(e.status==='graded'?e.score/e.maxScore:0)*e.weight,0)/weights*scale:null;
        const coefficient=Number(s.coefficient);
        if(average!==null){total+=average*coefficient;coefficients+=coefficient;}
        return {id:s.id,name:s.name,coefficient,average,entries,absent:entries.filter(e=>e.status==='absent').length,excused:entries.filter(e=>e.status==='excused').length};
      });
      return {...student,subjects:results,average:coefficients?total/coefficients:null};
    });
    return res.json({success:true,classe,period,scale,countAbsent,usesCoefficients:['Collège','Lycée'].includes(classe.cycle),data});
  });
}
