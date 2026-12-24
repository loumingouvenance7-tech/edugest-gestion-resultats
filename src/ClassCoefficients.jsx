import { useEffect, useState } from 'react';
export function ClassCoefficients({ api, classes }) {
  const [id,setId]=useState('');
  const [rows,setRows]=useState([]);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    if(!id) return;
    const controller=new AbortController();
    api(`/api/classes/${id}/coefficients`,{signal:controller.signal})
      .then(result=>{if(!controller.signal.aborted) setRows(result.data);})
      .catch(error=>{if(!controller.signal.aborted) setMessage(error.message);})
      .finally(()=>{if(!controller.signal.aborted) setBusy(false);});
    return ()=>controller.abort();
  },[api,id]);
  async function save(event) {
    event.preventDefault(); setBusy(true); setMessage('');
    try {
      await api(`/api/classes/${id}/coefficients`,{method:'PUT',body:{subjects:rows}});
      setMessage('Coefficients enregistrés.');
    } catch(error) {setMessage(error.message);}
    finally {setBusy(false);}
  }
  return <article className="surface form-surface academic-policy">
    <h2>Coefficients par classe</h2>
    <p className="muted">Réglez les coefficients du collège et du lycée selon les règles de votre établissement.</p>
    <label>Classe<select value={id} onChange={event=>{setId(event.target.value);setRows([]);setMessage('');setBusy(Boolean(event.target.value));}}>
      <option value="">Choisir une classe</option>{classes.filter(c=>['Collège','Lycée'].includes(c.cycle)).map(c=><option key={c.id} value={c.id}>{c.name} · {c.academic_year}</option>)}
    </select></label>
    {message && <p role="status">{message}</p>}
    {id && rows.length>0 && <form className="data-form" onSubmit={save}>
      {rows.map((row,index)=><label key={row.id}>{row.name}<input type="number" min="0.01" max="100" step="0.01" required value={row.coefficient ?? ''} onChange={event=>setRows(items=>items.map((item,i)=>i===index?{...item,coefficient:event.target.value}:item))}/></label>)}
      <button className="button-primary" disabled={busy}>Enregistrer les coefficients</button>
    </form>}
  </article>;
}
