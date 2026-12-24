import { useState } from 'react';
import { Archive, Check, Pencil, Plus, Search, X } from 'lucide-react';

const blankClass = { name: '', cycle: '', academicYear: '' };
const blankSubject = { code: '', name: '', coefficient: '1' };

export function StudentDirectory({ students, query, setQuery }) {
  return <><div className="page-heading"><div><p className="eyebrow">CLASSES AFFECTÉES</p><h1>Annuaire des étudiants</h1><p>Consultez les étudiants de vos classes.</p></div></div>
    <article className="surface table-surface"><div className="surface-heading"><h2>Étudiants · {students.length}</h2><label className="search-control"><Search size={16} /><input aria-label="Rechercher un étudiant" placeholder="Nom ou matricule" value={query} onChange={event => setQuery(event.target.value)} /></label></div>
      <div className="table-scroll"><table className="data-table"><thead><tr><th>Étudiant</th><th>Matricule</th><th>Classe</th></tr></thead><tbody>{students.map(student => <tr key={student.id}><td><strong>{student.full_name}</strong></td><td>{student.matricule}</td><td>{student.class_name}</td></tr>)}</tbody></table>{!students.length && <p className="empty-state">Aucun étudiant correspondant.</p>}</div>
    </article></>;
}

export function ClassesPage({ classes, onSubmit, busy, user }) {
  const [form, setForm] = useState(blankClass);
  const [editing, setEditing] = useState(null);
  const admin = user.role === 'admin';
  function reset() { setForm(blankClass); setEditing(null); }
  async function save(event) {
    event.preventDefault();
    const result = await onSubmit(`/api/classes${editing ? `/${editing}` : ''}`, editing ? 'PUT' : 'POST', form, editing ? 'Classe modifiée.' : 'Classe créée.');
    if (result) reset();
  }
  return <><div className="page-heading"><div><p className="eyebrow">STRUCTURE ACADÉMIQUE</p><h1>Classes et années</h1><p>Consultez les classes et les années de l’établissement.</p></div></div>
    <div className="module-layout">{admin && <article className="surface form-surface"><h2>{editing ? 'Modifier la classe' : 'Nouvelle classe'}</h2>
      <form className="data-form" onSubmit={save}>
        <label>Nom de la classe<input required maxLength={100} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} placeholder="Ex. Terminale C" /></label>
        <label>Cycle ou niveau<input required maxLength={80} value={form.cycle} onChange={event => setForm({ ...form, cycle: event.target.value })} /></label>
        <label>Année académique<input required maxLength={20} value={form.academicYear} onChange={event => setForm({ ...form, academicYear: event.target.value })} placeholder="Ex. 2026-2027" /></label>
        <button className="button-primary" disabled={busy}>{editing ? <Check size={16} /> : <Plus size={16} />}{editing ? 'Enregistrer' : 'Créer la classe'}</button>
        {editing && <button type="button" className="button-quiet" onClick={reset}><X size={16} />Annuler</button>}
      </form></article>}
      <article className="surface table-surface"><h2>Classes actives · {classes.length}</h2><div className="table-scroll"><table className="data-table"><thead><tr><th>Classe</th><th>Cycle</th><th>Année</th>{admin && <th>Actions</th>}</tr></thead>
        <tbody>{classes.map(item => <tr key={item.id}><td><strong>{item.name}</strong></td><td>{item.cycle}</td><td>{item.academic_year}</td>{admin && <td><div className="row-actions">
          <button className="icon-action" aria-label={`Modifier ${item.name}`} onClick={() => { setEditing(item.id); setForm({ name: item.name, cycle: item.cycle, academicYear: item.academic_year }); }}><Pencil size={16} /></button>
          <button className="icon-action danger" aria-label={`Archiver ${item.name}`} onClick={() => window.confirm(`Archiver ${item.name} ?`) && onSubmit(`/api/classes/${item.id}`, 'DELETE', {}, 'Classe archivée.')}><Archive size={16} /></button>
        </div></td>}</tr>)}</tbody></table>{!classes.length && <p className="empty-state">Aucune classe disponible.</p>}</div></article>
    </div></>;
}

export function SubjectsPage({ subjects, onSubmit, busy, user }) {
  const [form, setForm] = useState(blankSubject);
  const [editing, setEditing] = useState(null);
  const admin = user.role === 'admin';
  function reset() { setForm(blankSubject); setEditing(null); }
  async function save(event) {
    event.preventDefault();
    const result = await onSubmit(`/api/subjects${editing ? `/${editing}` : ''}`, editing ? 'PUT' : 'POST', form, editing ? 'Matière modifiée.' : 'Matière créée.');
    if (result) reset();
  }
  return <><div className="page-heading"><div><p className="eyebrow">PROGRAMME SCOLAIRE</p><h1>Matières</h1><p>Gérez les matières du cycle sélectionné.</p></div></div>
    <div className="module-layout">{admin && <article className="surface form-surface"><h2>{editing ? 'Modifier la matière' : 'Nouvelle matière'}</h2>
      <form className="data-form" onSubmit={save}>
        <label>Code<input required maxLength={30} value={form.code} onChange={event => setForm({ ...form, code: event.target.value })} placeholder="Ex. MATH" /></label>
        <label>Intitulé<input required maxLength={120} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} /></label>
        <button className="button-primary" disabled={busy}>{editing ? <Check size={16} /> : <Plus size={16} />}{editing ? 'Enregistrer' : 'Créer la matière'}</button>
        {editing && <button type="button" className="button-quiet" onClick={reset}><X size={16} />Annuler</button>}
      </form></article>}
      <article className="surface table-surface"><h2>Matières actives · {subjects.length}</h2><div className="table-scroll"><table className="data-table"><thead><tr><th>Code</th><th>Matière</th>{admin && <th>Actions</th>}</tr></thead>
        <tbody>{subjects.map(item => <tr key={item.id}><td><span className="code-tag">{item.code}</span></td><td><strong>{item.name}</strong></td>{admin && <td><div className="row-actions">
          <button className="icon-action" aria-label={`Modifier ${item.name}`} onClick={() => { setEditing(item.id); setForm({ code: item.code, name: item.name, coefficient: String(item.coefficient) }); }}><Pencil size={16} /></button>
          <button className="icon-action danger" aria-label={`Archiver ${item.name}`} onClick={() => window.confirm(`Archiver ${item.name} ?`) && onSubmit(`/api/subjects/${item.id}`, 'DELETE', {}, 'Matière archivée.')}><Archive size={16} /></button>
        </div></td>}</tr>)}</tbody></table>{!subjects.length && <p className="empty-state">Aucune matière disponible.</p>}</div></article>
    </div></>;
}
