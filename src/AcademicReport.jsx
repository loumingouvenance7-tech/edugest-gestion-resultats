import { useEffect, useState } from 'react';
import { FileSpreadsheet, Printer, Save } from 'lucide-react';

const format = value => value === null || value === undefined ? '—' : Number(value).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function printReport() {
  const closed = [...document.querySelectorAll('.academic-report details:not([open])')];
  closed.forEach(detail => { detail.open = true; });
  window.addEventListener('afterprint', () => closed.forEach(detail => { detail.open = false; }), { once: true });
  window.print();
}

export function AcademicReport({ api, classes = [], student = false }) {
  const [classId, setClassId] = useState('');
  const [period, setPeriod] = useState('');
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(student);

  useEffect(() => {
    if (!student && !classId) return;
    const controller = new AbortController();
    api(`/api/results/summary${student ? '' : `?classId=${encodeURIComponent(classId)}`}`, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setResult(data); })
      .catch(error => { if (!controller.signal.aborted) setError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [api, classId, student]);

  function changeClass(event) {
    const value = event.target.value;
    setResult(null); setError(''); setPeriod(''); setQuery(''); setLoading(Boolean(value)); setClassId(value);
  }

  const periods = [...new Set((result?.data || []).map(row => row.period))].sort((a, b) => a.localeCompare(b, 'fr'));
  const rows = (result?.data || []).filter(row => (!period || row.period === period) && (!query || `${row.studentName} ${row.matricule}`.toLocaleLowerCase('fr').includes(query.toLocaleLowerCase('fr'))));

  return <section className="surface academic-report" aria-label="Relevé des moyennes">
    <div className="surface-heading"><div><p className="eyebrow">RÉSULTATS PUBLIÉS</p><h2>{student ? 'Mes moyennes par période' : 'Relevé des moyennes'}</h2></div>
      {rows.length > 0 && <button type="button" className="button-secondary report-print" onClick={printReport}><Printer size={16} />Imprimer</button>}
    </div>
    <div className="report-filters">
      {!student && <label>Classe<select value={classId} onChange={changeClass}><option value="">Choisir une classe</option>{classes.map(item => <option key={item.id} value={item.id}>{item.name} · {item.academic_year}</option>)}</select></label>}
      {periods.length > 0 && <label>Période<select value={period} onChange={event => setPeriod(event.target.value)}><option value="">Toutes les périodes</option>{periods.map(item => <option key={item} value={item}>{item}</option>)}</select></label>}
      {!student && result?.configured && <label>Recherche<input value={query} onChange={event => setQuery(event.target.value)} placeholder="Nom ou matricule" /></label>}
    </div>
    {loading && <p role="status">Chargement du relevé…</p>}
    {error && <p className="flash flash-error" role="alert">{error}</p>}
    {!student && !classId && <p className="muted">Choisissez une classe pour afficher son relevé.</p>}
    {result && !result.configured && <p className="muted">Le calcul des moyennes n’a pas encore été configuré par l’administration.</p>}
    {result?.configured && rows.length === 0 && <p className="muted">Aucun résultat publié ne correspond à cette sélection.</p>}
    {result?.configured && rows.length > 0 && <>
      <p className="inline-help">Barème de {format(result.scale)}. Les évaluations sont pondérées par leur poids, puis les matières par leur coefficient. Les absences sont {result.absencePolicy === 'zero' ? 'comptées comme zéro' : 'exclues'} et les dispenses sont exclues.</p>
      <p className="inline-help">Ce relevé est recalculé avec les paramètres et coefficients actuels. Une modification de ces paramètres peut donc changer les moyennes des périodes précédentes.</p>
      <div className="report-list">{rows.map(row => <article className="report-item" key={`${row.studentId}-${row.period}`}>
        <div className="report-item-heading"><div><strong>{student ? row.period : row.studentName}</strong><small>{student ? row.className : `${row.matricule} · ${row.period}`} · {row.academicYear}</small></div><div className="report-average"><small>Moyenne</small><strong>{format(row.average)} / {format(result.scale)}</strong></div></div>
        <details><summary><FileSpreadsheet size={15} />Détail par matière</summary><div className="table-scroll"><table className="data-table"><thead><tr><th>Matière</th>{row.usesCoefficients && <th>Coefficient</th>}<th>Moyenne</th><th>Absences</th><th>Dispenses</th></tr></thead><tbody>{row.subjects.map(subject => <tr key={subject.id}><td>{subject.name}</td>{row.usesCoefficients && <td>{subject.coefficient}</td>}<td>{format(subject.average)}</td><td>{subject.absences}</td><td>{subject.excused}</td></tr>)}</tbody></table></div></details>
      </article>)}</div>
    </>}
  </section>;
}

export function AcademicPolicy({ settings, onSubmit, busy }) {
  let policy = {};
  try { policy = JSON.parse(settings.grading_policy || '{}'); } catch { /* configuration incomplète */ }
  const [method, setMethod] = useState(policy.method || '');
  const [absencePolicy, setAbsencePolicy] = useState(policy.absencePolicy || '');
  async function save(event) {
    event.preventDefault();
    await onSubmit('/api/settings/academic-policy', 'PUT', { enabled: method === 'weighted_normalized', absencePolicy }, 'Règle de calcul enregistrée.');
  }
  return <article className="surface form-surface academic-policy"><div className="surface-heading"><div><p className="eyebrow">CALCUL DES RÉSULTATS</p><h2>Règle des moyennes</h2></div></div>
    <p className="muted">Choisissez la règle approuvée par votre établissement. Le calcul convertit chaque note vers le barème général, applique le poids de l’évaluation, puis le coefficient de la matière.</p>
    <form className="data-form" onSubmit={save}><label>Méthode<select value={method} onChange={event => setMethod(event.target.value)}><option value="">Calcul désactivé</option><option value="weighted_normalized">Moyenne pondérée après conversion</option></select></label>
      {method && <label>Traitement des absences<select required value={absencePolicy} onChange={event => setAbsencePolicy(event.target.value)}><option value="">Choisir une règle</option><option value="exclude">Exclure du calcul</option><option value="zero">Compter comme zéro</option></select></label>}
      <button className="button-primary" disabled={busy}><Save size={16} />Enregistrer la règle</button>
    </form>
  </article>;
}
