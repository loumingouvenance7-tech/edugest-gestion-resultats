import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer } from 'lucide-react';
const fmt=v=>v==null?'—':Number(v).toLocaleString('fr-FR',{maximumFractionDigits:2,minimumFractionDigits:2});
const cyclesOf=classes=>[...new Set(classes.map(c=>c.cycle))];

export function ClassPicker({classes,value,onChange,allowAll=false,onCycleChange}) {
  const [cycle,setCycle]=useState('');
  return <>
    <label>Cycle<select value={cycle} onChange={e=>{setCycle(e.target.value);onChange('');onCycleChange?.(e.target.value);}}>
      <option value="">{allowAll?'Tous les cycles':'Choisir un cycle'}</option>
      {cyclesOf(classes).map(c=><option key={c}>{c}</option>)}
    </select></label>
    <label>Classe<select value={value} disabled={!cycle} onChange={e=>onChange(e.target.value)}>
      <option value="">{allowAll?'Toutes les classes du cycle':'Choisir une classe'}</option>
      {classes.filter(c=>c.cycle===cycle).map(c=><option key={c.id} value={c.id}>{c.name} · {c.academic_year}</option>)}
    </select></label>
  </>;
}
function Sheet({result,student,mode}) {
  const {classe,scale,period,usesCoefficients,countAbsent}=result;
  return <article className="bulletin-sheet">
    <header className="bulletin-header">
      {classe.logo?<img className="bulletin-logo" src={classe.logo} alt="Logo de l’établissement"/>:
        <div className="bulletin-logo bulletin-monogram">{(classe.schoolName||'Établissement').slice(0,2).toUpperCase()}</div>}
      <div><h2>{classe.schoolName||'Établissement à renseigner'}</h2><p>{classe.address}</p><p>{classe.contact}</p></div>
    </header>
    <div className="bulletin-title"><span>ANNÉE ACADÉMIQUE · {classe.academicYear}</span>
      <h1>{mode==='subject'?'Relevé de notes par matière':'Bulletin de notes'}</h1><p>{period} · {classe.name}</p></div>
    <div className="bulletin-identity"><div><small>Élève / étudiant</small><strong>{student.fullName}</strong></div>
      <div><small>Matricule</small><strong>{student.matricule}</strong></div><div><small>Cycle</small><strong>{classe.cycle}</strong></div></div>
    {mode==='subject' ? student.subjects.map(s=><div key={s.id}>
      <h3>{s.name}</h3>
      <table className="bulletin-table"><thead><tr><th>Évaluation</th><th>Date</th><th>Note</th><th>Poids</th><th>Observation</th></tr></thead>
        <tbody>{s.entries.map((e,i)=><tr key={i}><td>{e.title}</td><td>{e.heldOn?.slice(0,10)||'—'}</td>
          <td>{e.status==='graded'?`${fmt(e.score)} / ${fmt(e.maxScore)}`:({absent:'Absent',excused:'Dispensé',pending:'Non renseigné'}[e.status]||'—')}</td>
          <td>{fmt(e.weight)}</td><td>{e.comment||'—'}</td></tr>)}</tbody></table>
      {!s.entries.length&&<p>Aucune évaluation publiée pour cette période.</p>}
    </div>) : <table className="bulletin-table"><thead><tr><th>Matière</th><th>Moyenne / {fmt(scale)}</th>
      {usesCoefficients&&<th>Coef.</th>}<th>Absences</th><th>Dispenses</th></tr></thead>
      <tbody>{student.subjects.map(s=><tr key={s.id}><td>{s.name}</td><td>{fmt(s.average)}</td>
        {usesCoefficients&&<td>{fmt(s.coefficient)}</td>}<td>{s.absent}</td><td>{s.excused}</td></tr>)}</tbody></table>}
    <div className="bulletin-total"><span>{mode==='subject'?'Moyenne de la matière':'Moyenne générale'}</span>
      <strong>{fmt(student.average)} / {fmt(scale)}</strong></div>
    <p className="bulletin-note">Évaluations publiées uniquement. Absences {countAbsent?'comptées comme zéro':'exclues du calcul'}, dispenses exclues. Les valeurs non renseignées apparaissent avec un tiret.</p>
    <div className="bulletin-signatures"><span>Signature de l’enseignant</span><span>Visa de l’administration</span><span>Signature du parent / étudiant</span></div>
  </article>;
}
export function Bulletins({api,classes,catalog}) {
  const [classId,setClassId]=useState(''),[subjectId,setSubjectId]=useState(''),[mode,setMode]=useState('bulletin');
  const [period,setPeriod]=useState(''),[scale,setScale]=useState('20'),[result,setResult]=useState(null);
  const [studentId,setStudentId]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const subjects=catalog.find(c=>String(c.id)===classId)?.subjects||[];
  async function load(e) {
    e.preventDefault();setBusy(true);setError('');setResult(null);setStudentId('');
    try {
      const q=new URLSearchParams({classId,period,scale,...(mode==='subject'?{subjectId}:{})});
      const r=await api('/api/management/bulletin?'+q);setResult({...r,mode});
    } catch(err){setError(err.message);} finally{setBusy(false);}
  }
  const students=(result?.data||[]).filter(s=>!studentId||String(s.id)===studentId);
  return <><div className="page-heading"><div><p className="eyebrow">DOCUMENTS ACADÉMIQUES</p>
    <h1>Bulletins et relevés</h1><p>Préparez des documents par classe, période ou matière.</p></div></div>
    <article className="surface form-surface"><form className="data-form" onSubmit={load}>
      <ClassPicker classes={classes} value={classId} onChange={v=>{setClassId(v);setSubjectId('');setResult(null);}}/>
      <label>Document<select value={mode} onChange={e=>{setMode(e.target.value);setResult(null);setSubjectId('');}}>
        <option value="bulletin">Bulletin de toutes les matières</option><option value="subject">Relevé par matière</option></select></label>
      {mode==='subject'&&<label>Matière<select required value={subjectId} onChange={e=>setSubjectId(e.target.value)}>
        <option value="">Choisir</option>{subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
      <label>Période exacte des évaluations<input required value={period} onChange={e=>{setPeriod(e.target.value);setResult(null);}} placeholder="Trimestre 1"/></label>
      <label>Barème du document<input required type="number" min="0.01" max="1000" step="0.01" value={scale} onChange={e=>{setScale(e.target.value);setResult(null);}}/></label>
      <button className="button-primary" disabled={!classId||busy}>Générer l’aperçu</button>
    </form>{error&&<p role="alert">{error}</p>}</article>
    {result&&<><div className="surface form-surface bulletin-controls">
      <label>Élève / étudiant<select value={studentId} onChange={e=>setStudentId(e.target.value)}>
        <option value="">Toute la classe</option>{result.data.map(s=><option key={s.id} value={s.id}>{s.fullName} · {s.matricule}</option>)}</select></label>
      <button className="button-primary" disabled={!students.length} onClick={()=>window.print()}><Printer size={16}/> Imprimer / enregistrer en PDF</button>
      {!students.length&&<p>Aucun élève actif dans cette classe.</p>}
    </div>
    <div className="bulletin-preview">{students.map(s=><Sheet key={s.id} result={result} student={s} mode={result.mode}/>)}</div>
    {createPortal(<div className="bulletin-print-area">{students.map(s=><Sheet key={s.id} result={result} student={s} mode={result.mode}/>)}</div>,document.body)}</>}
  </>;
}
