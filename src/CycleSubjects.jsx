import { useEffect, useState } from 'react';
import { SubjectsPage } from './AcademicCatalog.jsx';

export function CycleSubjects({api,data,user,onSubmit,busy}) {
  const [cycle,setCycle]=useState('');
  const [classId,setClassId]=useState('');
  const [subjectId,setSubjectId]=useState('');
  const [rows,setRows]=useState([]);
  const [newSubject,setNewSubject]=useState('');
  const [form,setForm]=useState({description:'',topics:'',published:false});
  const [message,setMessage]=useState('');
  const [loading,setLoading]=useState(false);
  const catalog=data.catalog || [];
  const cycles=[...new Set(catalog.map(c=>c.cycle))];
  const classes=catalog.filter(c=>c.cycle===cycle);
  const current=classes.find(c=>String(c.id)===classId);
  const ids=new Set((current?.subjects || []).map(s=>Number(s.id)));
  const cycleIds=new Set(classes.flatMap(c=>c.subjects.map(s=>Number(s.id))));
  const visible=(data.subjects || []).filter(s=>classId?ids.has(Number(s.id)):cycleIds.has(Number(s.id)));
  useEffect(()=>{
    if(!classId||user.role!=='admin') return;
    const controller=new AbortController();
    api(`/api/classes/${classId}/curriculum`,{signal:controller.signal})
      .then(result=>{if(!controller.signal.aborted) setRows(result.data);})
      .catch(error=>{if(!controller.signal.aborted) setMessage(error.message);})
      .finally(()=>{if(!controller.signal.aborted) setLoading(false);});
    return ()=>controller.abort();
  },[api,classId,user.role]);
  function selectClass(value) {
    setClassId(value);setSubjectId('');setRows([]);setMessage('');setNewSubject('');setLoading(Boolean(value)&&user.role==='admin');
    setForm({description:'',topics:'',published:false});
  }
  function selectSubject(value) {
    setSubjectId(value);setMessage('');
    const row=rows.find(r=>String(r.id)===value);
    setForm({description:row?.description || '',topics:row?.topics || '',published:Boolean(row?.published)});
  }
  async function save(event) {
    event.preventDefault();setMessage('');
    try {
      await api(`/api/classes/${classId}/subjects/${subjectId}/program`,{method:'PUT',body:form});
      setRows(items=>items.map(r=>String(r.id)===subjectId?{...r,...form}:r));
      setMessage('Programme de cette classe enregistré.');
    } catch(error) {setMessage(error.message);}
  }
  async function add(event) {
    event.preventDefault();
    try {
      const saved=await onSubmit(`/api/classes/${classId}/subjects`,'POST',{subjectId:newSubject},'Matière associée.');
      if(!saved) return;
      const result=await api(`/api/classes/${classId}/curriculum`);
      setRows(result.data);setNewSubject('');setMessage('Matière associée.');
    } catch(error) {setMessage(error.message);}
  }
  return <>
    <div className="surface form-surface academic-policy">
      <h2>Organisation par cycle</h2>
      <div className="data-form">
        <label>Cycle<select value={cycle} onChange={event=>{setCycle(event.target.value);selectClass('');}}>
          <option value="">Choisir un cycle</option>{cycles.map(c=><option key={c}>{c}</option>)}
        </select></label>
        {cycle && <label>Classe<select value={classId} onChange={event=>selectClass(event.target.value)}>
          <option value="">Toutes les classes de ce cycle</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name} · {c.academicYear}</option>)}
        </select></label>}
      </div>
    </div>
    {cycle && <SubjectsPage subjects={visible} onSubmit={onSubmit} busy={busy} user={user}/>}
    {classId && user.role==='admin' && <article className="surface form-surface academic-policy">
      <h2>Programme de {current?.name}</h2>
      <p className="muted">Les chapitres sont enregistrés pour cette classe et cette matière uniquement.</p>
      {loading && <p>Chargement…</p>}
      <form className="data-form" onSubmit={save}>
        <label>Matière<select value={subjectId} onChange={event=>selectSubject(event.target.value)}>
          <option value="">Choisir une matière</option>{rows.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
        </select></label>
        {subjectId && <>
          <label>Description<textarea value={form.description} maxLength={4000} onChange={event=>setForm({...form,description:event.target.value})}/></label>
          <label>Chapitres, un par ligne<textarea value={form.topics} maxLength={12000} rows={6} onChange={event=>setForm({...form,topics:event.target.value})}/></label>
          <label><input type="checkbox" checked={form.published} onChange={event=>setForm({...form,published:event.target.checked})}/> Publier ce programme</label>
          <button className="button-primary">Enregistrer le programme</button>
        </>}
      </form>
      <form className="data-form" onSubmit={add}>
        <label>Ajouter une matière à cette classe<select required value={newSubject} onChange={event=>setNewSubject(event.target.value)}>
          <option value="">Choisir</option>{(data.subjects || []).filter(s=>!rows.some(r=>Number(r.id)===Number(s.id))).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label><button className="button-secondary">Associer la matière</button>
      </form>
      {message && <p role="status">{message}</p>}
    </article>}
  </>;
}
