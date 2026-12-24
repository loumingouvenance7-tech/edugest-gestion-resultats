import { useCallback, useEffect, useState } from 'react';
import { ClassPicker } from './ManagementUI.jsx';
import { subjectsForClass } from './catalog-utils.js';
const today=()=>new Date().toLocaleDateString('sv-SE');
const amount=(v,currency='XAF')=>`${Number(v||0).toLocaleString('fr-FR')} ${currency}`;
const methods={cash:'Espèces',mobile:'Mobile Money',transfer:'Virement',cheque:'Chèque',card:'Carte',other:'Autre'};
const statuses={planned:'Prévue',started:'En cours',completed:'Terminée'};
function useMessage() {
  const [message,setMessage]=useState('');
  return [message,setMessage];
}
export function SchoolsPage({api,classes}) {
  const [schools,setSchools]=useState([]),[links,setLinks]=useState([]),[selected,setSelected]=useState('');
  const [classId,setClassId]=useState(''),[schoolId,setSchoolId]=useState(''),[cycle,setCycle]=useState(''),[message,setMessage]=useMessage();
  const blank={name:'',address:'',contact:'',currency:'XAF',logo:null};
  const [form,setForm]=useState(blank);
  const reload=useCallback(async()=>{const r=await api('/api/management/schools');setSchools(r.schools);setLinks(r.links);},[api]);
  useEffect(()=>{let active=true;api('/api/management/schools').then(r=>{if(active){setSchools(r.schools);setLinks(r.links);}})
    .catch(e=>{if(active)setMessage(e.message);});return ()=>{active=false;};},[api,setMessage]);
  function choose(id) {setSelected(id);setForm(schools.find(s=>String(s.id)===id)||blank);setMessage('');}
  async function logo(file) {
    if(!file) return;
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)){setMessage('Choisissez une image PNG, JPEG ou WebP.');return;}
    try {
      const image=await createImageBitmap(file);
      const ratio=Math.min(1,320/Math.max(image.width,image.height));
      const canvas=document.createElement('canvas');canvas.width=Math.round(image.width*ratio);canvas.height=Math.round(image.height*ratio);
      canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);image.close();
      const value=canvas.toDataURL('image/png');
      if(value.length>110000) {setMessage('Logo trop volumineux. Utilisez une image plus simple.');return;}
      setForm(f=>({...f,logo:value}));setMessage('');
    } catch {setMessage('Image illisible.');}
  }
  async function save(e) {
    e.preventDefault();
    try {const r=await api('/api/management/schools'+(selected?'/'+selected:''),{method:selected?'PUT':'POST',body:form});
      await reload();setSelected(String(r.id));setMessage('Établissement enregistré.');}
    catch(err){setMessage(err.message);}
  }
  async function assign(e) {
    e.preventDefault();
    try {await api('/api/management/classes/'+classId+'/school',{method:'PUT',body:{schoolId}});await reload();setMessage('Classe associée à l’établissement.');}
    catch(err){setMessage(err.message);}
  }
  async function assignCycle() {
    const ids=classes.filter(c=>c.cycle===cycle).map(c=>c.id);
    if(!ids.length||!schoolId||!window.confirm('Rattacher toutes les classes de ce cycle à l’école sélectionnée ?')) return;
    try {await api('/api/management/school-classes',{method:'PUT',body:{schoolId,classIds:ids}});
      await reload();setMessage('Classes du cycle rattachées.');}
    catch(err){setMessage(err.message);}
  }
  return <><div className="page-heading"><div><p className="eyebrow">IDENTITÉ DES ÉTABLISSEMENTS</p><h1>Écoles et logos</h1></div></div>
    <article className="surface form-surface"><form className="data-form" onSubmit={save}>
      <label>Établissement<select value={selected} onChange={e=>choose(e.target.value)}><option value="">Nouvel établissement</option>
        {schools.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      {['name','address','contact','currency'].map((key,i)=><label key={key}>{['Nom','Adresse','Contact','Devise (code à 3 lettres)'][i]}
        <input required={key==='name'||key==='currency'} maxLength={[180,255,160,3][i]} value={form[key]} onChange={e=>setForm({...form,[key]:e.target.value})}/></label>)}
      <label>Logo PNG, JPEG ou WebP<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>logo(e.target.files[0])}/></label>
      {form.logo&&<><img className="school-logo-preview" src={form.logo} alt="Logo"/><button type="button" onClick={()=>setForm({...form,logo:null})}>Retirer le logo</button></>}
      <button className="button-primary">Enregistrer l’établissement</button>
    </form></article>
    <article className="surface form-surface"><h2>Rattacher une classe</h2><form className="data-form" onSubmit={assign}>
      <ClassPicker classes={classes} value={classId} onChange={setClassId} onCycleChange={setCycle}/>
      <label>École<select required value={schoolId} onChange={e=>setSchoolId(e.target.value)}><option value="">Choisir</option>
        {schools.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <button className="button-primary" disabled={!classId}>Associer</button>
      <button type="button" className="button-secondary" disabled={!cycle||!schoolId} onClick={assignCycle}>Associer tout le cycle</button>
    </form></article>
    {message&&<p role="status">{message}</p>}
    <article className="surface table-surface"><h2>Classes par établissement</h2><div className="table-scroll"><table className="data-table">
      <thead><tr><th>Classe</th><th>Établissement</th></tr></thead><tbody>{links.map(l=><tr key={l.classId}>
        <td>{classes.find(c=>Number(c.id)===Number(l.classId))?.name||'Classe archivée'}</td>
        <td>{schools.find(s=>Number(s.id)===Number(l.schoolId))?.name}</td></tr>)}</tbody></table></div></article></>;
}

export function EnrollmentsPage({api,classes}) {
  const [classId,setClassId]=useState(''),[cycle,setCycle]=useState(''),[month,setMonth]=useState(today().slice(0,7));
  const [rows,setRows]=useState([]),[message,setMessage]=useMessage(),[version,setVersion]=useState(0);
  const [form,setForm]=useState({classId:'',fullName:'',matricule:'',enrolledOn:today(),registrationFee:'',monthlyFee:''});
  const [payment,setPayment]=useState({enrollmentId:'',kind:'monthly',month:today().slice(0,7),amount:'',method:'cash',paidOn:today(),reference:''});
  const [voidId,setVoidId]=useState(''),[reason,setReason]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    api('/api/management/enrollments?'+new URLSearchParams({classId,month}),{signal:controller.signal})
      .then(r=>{if(!controller.signal.aborted)setRows(r.data);}).catch(e=>{if(!controller.signal.aborted)setMessage(e.message);});
    return ()=>controller.abort();
  },[api,classId,month,version,setMessage]);
  const visible=rows.filter(r=>!cycle||r.cycle===cycle);
  const summaries=new Map();
  for(const r of visible) {
    const key=r.classId+'-'+r.currency;
    if(!summaries.has(key)) summaries.set(key,{name:r.className,cycle:r.cycle,currency:r.currency,count:0,paid:0,monthly:0,due:0});
    const s=summaries.get(key);s.count++;if(Number(r.registrationPaid)>=Number(r.registrationFee))s.paid++;
    s.monthly+=Number(r.monthlyPaid);
    if(r.status==='enrolled'&&r.enrolledOn.slice(0,7)<=month) s.due+=Number(r.monthlyFee);
  }
  const refresh=()=>setVersion(v=>v+1);
  async function action(path,body,method='POST') {
    try {await api(path,{method,body});setMessage('Enregistrement effectué.');refresh();return true;}
    catch(e){setMessage(e.message);return false;}
  }
  async function enroll(e) {e.preventDefault();if(await action('/api/management/enrollments',form))
    setForm({...form,fullName:'',matricule:''});}
  async function pay(e) {e.preventDefault();if(await action('/api/management/payments',payment)) setPayment({...payment,amount:'',reference:''});}
  async function voidPayment(e) {e.preventDefault();if(await action('/api/management/payments/'+voidId+'/void',{reason})) {setVoidId('');setReason('');}}
  return <><div className="page-heading"><div><p className="eyebrow">GESTION ADMINISTRATIVE</p><h1>Inscriptions et paiements</h1>
    <p>Registre mensuel des inscriptions et des versements enregistrés.</p></div></div>
    {message&&<p className="flash" role="status">{message}</p>}
    <article className="surface form-surface"><h2>Filtrer le registre</h2><div className="data-form">
      <ClassPicker classes={classes} value={classId} onChange={setClassId} allowAll onCycleChange={setCycle}/>
      <label>Mois de suivi<input type="month" required value={month} onChange={e=>setMonth(e.target.value||today().slice(0,7))}/></label>
    </div></article>
    <article className="surface table-surface"><h2>Récapitulatif de {month}</h2><div className="table-scroll"><table className="data-table">
      <thead><tr><th>Cycle / classe</th><th>Inscrits</th><th>Inscriptions soldées</th><th>Mensualités reçues</th><th>Mensualités prévues</th></tr></thead>
      <tbody>{[...summaries.entries()].map(([key,s])=><tr key={key}><td>{s.cycle}<small>{s.name}</small></td><td>{s.count}</td><td>{s.paid}</td>
        <td>{amount(s.monthly,s.currency)}</td><td>{amount(s.due,s.currency)}</td></tr>)}</tbody>
    </table></div><p className="muted">Les mensualités prévues concernent les inscriptions actuellement actives, à partir de leur mois d’inscription. Les versements incluent les paiements partiels.</p></article>
    <article className="surface table-surface"><h2>Inscriptions · {visible.length}</h2><div className="table-scroll"><table className="data-table">
      <thead><tr><th>Nom</th><th>Classe</th><th>Inscription</th><th>Mensualité · {month}</th><th>Statut</th><th>Versements</th></tr></thead>
      <tbody>{visible.map(r=><tr key={r.id}><td><strong>{r.fullName}</strong><small>{r.matricule}</small></td>
        <td>{r.className}<small>{r.cycle}</small></td><td>{amount(r.registrationPaid,r.currency)} / {amount(r.registrationFee,r.currency)}</td>
        <td>{amount(r.monthlyPaid,r.currency)} / {amount(r.monthlyFee,r.currency)}</td><td>
          <button className="button-quiet" onClick={()=>action('/api/management/enrollments/'+r.id+'/status',
            {status:r.status==='enrolled'?'withdrawn':'enrolled'},'PATCH')}>{r.status==='enrolled'?'Inscrit':'Retiré'} · changer</button></td>
        <td><details><summary>Historique ({r.payments.length})</summary>{r.payments.map(p=><p key={p.id}>
          {p.paidOn?.slice(0,10)} · {p.kind==='registration'?'Inscription':p.month} · {amount(p.amount,r.currency)} · {methods[p.method]}
          {p.voidedAt?' · Annulé : '+p.voidReason:<button className="button-quiet" onClick={()=>{setVoidId(String(p.id));setReason('');}}>Corriger</button>}
        </p>)}</details></td></tr>)}</tbody></table>{!visible.length&&<p className="empty-state">Aucune inscription pour cette sélection.</p>}</div></article>
    <div className="module-layout"><article className="surface form-surface"><h2>Nouvelle inscription</h2>
      <form className="data-form" onSubmit={enroll}><ClassPicker classes={classes} value={form.classId} onChange={v=>setForm({...form,classId:v})}/>
        {[['fullName','Nom complet','text'],['matricule','Matricule','text'],['enrolledOn','Date','date'],['registrationFee','Frais d’inscription','number'],['monthlyFee','Mensualité','number']].map(([k,l,t])=><label key={k}>{l}
          <input required type={t} min={t==='number'?'0':undefined} step={t==='number'?'0.01':undefined} value={form[k]} onChange={e=>setForm({...form,[k]:e.target.value})}/></label>)}
        <button className="button-primary" disabled={!form.classId}>Enregistrer l’inscription</button></form></article>
      <article className="surface form-surface"><h2>Enregistrer un versement reçu</h2><form className="data-form" onSubmit={pay}>
        <label>Inscription<select required value={payment.enrollmentId} onChange={e=>setPayment({...payment,enrollmentId:e.target.value})}>
          <option value="">Choisir</option>{rows.map(r=><option key={r.id} value={r.id}>{r.fullName} · {r.className} · {r.academicYear}</option>)}</select></label>
        <label>Nature<select value={payment.kind} onChange={e=>setPayment({...payment,kind:e.target.value})}><option value="monthly">Mensualité</option><option value="registration">Inscription</option></select></label>
        {payment.kind==='monthly'&&<label>Mois concerné<input required type="month" value={payment.month} onChange={e=>setPayment({...payment,month:e.target.value})}/></label>}
        <label>Montant reçu<input required type="number" min="0.01" step="0.01" value={payment.amount} onChange={e=>setPayment({...payment,amount:e.target.value})}/></label>
        <label>Modalité<select value={payment.method} onChange={e=>setPayment({...payment,method:e.target.value})}>{Object.entries(methods).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <label>Date du versement<input required type="date" value={payment.paidOn} onChange={e=>setPayment({...payment,paidOn:e.target.value})}/></label>
        <label>Référence du reçu<input maxLength={100} value={payment.reference} onChange={e=>setPayment({...payment,reference:e.target.value})}/></label>
        <button className="button-primary">Enregistrer le versement</button></form></article></div>
    {voidId&&<article className="surface form-surface"><h2>Annuler une écriture de paiement</h2><form className="data-form" onSubmit={voidPayment}>
      <label>Motif de correction<input required maxLength={255} value={reason} onChange={e=>setReason(e.target.value)}/></label>
      <button className="button-primary">Annuler cette écriture</button><button type="button" onClick={()=>setVoidId('')}>Fermer</button>
    </form></article>}
  </>;
}

export function PedagogyPage({api,classes,catalog,subjects,assignments=[],user}) {
  const [filter,setFilter]=useState(''),[cycle,setCycle]=useState(''),[logs,setLogs]=useState([]),[overview,setOverview]=useState([]),[activity,setActivity]=useState([]);
  const [message,setMessage]=useState(''),[version,setVersion]=useState(0);
  const [editing,setEditing]=useState(null);
  const [form,setForm]=useState({classId:'',subjectId:'',teacherId:'',lessonDate:today(),period:'',topic:'',status:'planned',notes:''});
  const admin=user.role==='admin';
  const available=subjectsForClass({catalog,subjects},form.classId);
  const assigned=assignments.filter(a=>String(a.classId)===form.classId&&String(a.subjectId)===form.subjectId);
  useEffect(()=>{
    const ctl=new AbortController(), q=filter?'?classId='+filter:'';
    Promise.all([api('/api/management/lesson-progress'+q,{signal:ctl.signal}),
      admin?api('/api/management/overview'+q,{signal:ctl.signal}):Promise.resolve({data:[],activity:[]})])
      .then(([a,b])=>{if(!ctl.signal.aborted){setLogs(a.data);setOverview(b.data);setActivity(b.activity);}})
      .catch(e=>{if(!ctl.signal.aborted)setMessage(e.message);});
    return ()=>ctl.abort();
  },[api,filter,admin,version]);
  async function save(e) {
    e.preventDefault();
    try {await api('/api/management/lesson-progress',{method:'POST',body:form});
      setForm({...form,topic:'',notes:''});setMessage('Séance enregistrée.');setVersion(v=>v+1);}
    catch(err){setMessage(err.message);}
  }
  async function update(log,status) {
    try {await api('/api/management/lesson-progress/'+log.id,{method:'PATCH',body:{status,notes:log.notes}});
      setEditing(null);setMessage('Séance actualisée.');setVersion(v=>v+1);}
    catch(err){setMessage(err.message);}
  }
  const classCycle=new Map(classes.map(c=>[Number(c.id),c.cycle]));
  const visibleOverview=overview.filter(r=>!cycle||r.cycle===cycle);
  const visibleLogs=logs.filter(r=>!cycle||classCycle.get(Number(r.classId))===cycle);
  return <><div className="page-heading"><div><p className="eyebrow">ENSEIGNEMENT</p><h1>Suivi pédagogique</h1>
    <p>Consultez les séances, l’avancement déclaré et les évaluations par classe et matière.</p></div></div>
    {message&&<p role="status" className="flash">{message}</p>}
    <article className="surface form-surface"><h2>Filtrer le suivi</h2><div className="data-form">
      <ClassPicker classes={classes} value={filter} onChange={setFilter} allowAll onCycleChange={setCycle}/>
    </div></article>
    {admin&&<article className="surface table-surface"><h2>État des programmes</h2><div className="table-scroll"><table className="data-table">
      <thead><tr><th>Classe</th><th>Matière</th><th>Programme</th><th>Séances terminées</th><th>Évaluations publiées</th></tr></thead>
      <tbody>{visibleOverview.map(r=><tr key={r.classId+'-'+r.subjectId}><td>{r.className}</td><td>{r.subjectName}</td>
        <td>{r.published?'Publié':r.topics?'Brouillon':'À renseigner'}</td><td>{r.completed} / {r.sessions}</td>
        <td>{r.publishedAssessments} / {r.assessments}</td></tr>)}</tbody></table></div></article>}
    <article className="surface form-surface"><h2>Déclarer une séance</h2><form className="data-form" onSubmit={save}>
      <ClassPicker classes={classes} value={form.classId} onChange={v=>setForm({...form,classId:v,subjectId:'',teacherId:''})}/>
      <label>Matière<select required value={form.subjectId} onChange={e=>setForm({...form,subjectId:e.target.value,teacherId:''})}>
        <option value="">Choisir</option>{available.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      {admin&&<label>Enseignant affecté<select required value={form.teacherId} onChange={e=>setForm({...form,teacherId:e.target.value})}>
        <option value="">Choisir</option>{assigned.map(a=><option key={a.teacherId} value={a.teacherId}>{a.teacherName}</option>)}</select></label>}
      {[['lessonDate','Date','date'],['period','Période','text'],['topic','Titre de la séance ou chapitre','text']].map(([k,l,t])=><label key={k}>{l}
        <input required type={t} value={form[k]} onChange={e=>setForm({...form,[k]:e.target.value})}/></label>)}
      <label>État<select value={form.status} onChange={e=>setForm({...form,status:e.target.value})}>
        {Object.entries(statuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <label>Observations<textarea value={form.notes} maxLength={5000} onChange={e=>setForm({...form,notes:e.target.value})}/></label>
      <button className="button-primary" disabled={!form.classId||!form.subjectId}>Enregistrer la séance</button>
    </form></article>
    <article className="surface table-surface"><h2>Journal des séances</h2><div className="table-scroll"><table className="data-table">
      <thead><tr><th>Date</th><th>Classe / matière</th><th>Enseignant</th><th>Séance</th><th>État</th><th>Observations</th></tr></thead>
      <tbody>{visibleLogs.map(r=><tr key={r.id}><td>{r.lessonDate?.slice(0,10)}</td><td>{r.className}<small>{r.subjectName}</small></td>
        <td>{r.teacherName}</td><td>{r.topic}<small>{r.period}</small></td>
        <td><select value={r.status} onChange={e=>update(r,e.target.value)}>{Object.entries(statuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></td>
        <td>{r.notes||'—'} <button className="button-quiet" onClick={()=>setEditing({...r})}>Modifier</button></td></tr>)}</tbody></table>{!visibleLogs.length&&<p>Aucune séance enregistrée.</p>}</div></article>
    {editing&&<article className="surface form-surface"><h2>Modifier la séance</h2><p>{editing.topic}</p>
      <form className="data-form" onSubmit={e=>{e.preventDefault();update(editing,editing.status);}}>
        <label>État<select value={editing.status} onChange={e=>setEditing({...editing,status:e.target.value})}>
          {Object.entries(statuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <label>Observations<textarea maxLength={5000} value={editing.notes} onChange={e=>setEditing({...editing,notes:e.target.value})}/></label>
        <button className="button-primary">Enregistrer les modifications</button><button type="button" onClick={()=>setEditing(null)}>Annuler</button>
      </form></article>}
    {admin&&<article className="surface table-surface"><h2>Activité récente des enseignants</h2><div className="table-scroll"><table className="data-table">
      <thead><tr><th>Date</th><th>Enseignant</th><th>Action</th><th>Élément</th></tr></thead>
      <tbody>{activity.map(a=><tr key={a.id}><td>{a.createdAt?.slice(0,10)}</td><td>{a.actor}</td><td>{a.action}</td><td>{a.entity}</td></tr>)}</tbody>
    </table></div></article>}
  </>;
}
