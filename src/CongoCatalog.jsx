import { useEffect, useState } from 'react';

export function CongoCatalog({ api }) {
  const [classes, setClasses] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [cycle, setCycle] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api('/api/public/catalog', { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setClasses(result.data || []);
    }).catch(err => { if (!controller.signal.aborted) setError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [api, attempt]);
  const cycles = [...new Set(classes.map(item => item.cycle))];
  const normalized = query.toLocaleLowerCase('fr');
  const visible = classes.filter(item => (!cycle || item.cycle === cycle) &&
    (!normalized || [item.name, ...item.subjects.map(subject => subject.name)].join(' ').toLocaleLowerCase('fr').includes(normalized)));
  return <section className="public-catalog">
    <div className="surface form-surface">
      <p className="eyebrow">RÉPUBLIQUE DU CONGO</p>
      <h2>Classes et matières par niveau</h2>
      <p className="muted">Catalogue indicatif, de la garderie au doctorat. Les coefficients du collège et du lycée sont proposés à validation. Les unités universitaires sont indicatives. Les chapitres publiés sont propres à chaque classe.</p>
      <p className="muted">Références
        <a href="https://sgg.cg/JO/2022/congo-jo-2022-36.pdf" target="_blank" rel="noreferrer"> Journal officiel du Congo</a> ·
        <a href="https://umng.cg/sites/default/files/Les%20offres%20de%20formation%20a%CC%80%20l%27UMNG.pdf" target="_blank" rel="noreferrer"> Offres de formation de l’UMNG</a>
      </p>
      <div className="public-filters">
        <label>Recherche<input value={query} onChange={event => setQuery(event.target.value)} placeholder="Classe ou matière" /></label>
        <label>Cycle<select value={cycle} onChange={event => setCycle(event.target.value)}><option value="">Tous les cycles</option>{cycles.map(item => <option key={item}>{item}</option>)}</select></label>
      </div>
      {loading && <p role="status">Chargement du catalogue…</p>}
      {error && <p role="alert">{error} <button onClick={() => { setError(''); setLoading(true); setAttempt(value => value + 1); }}>Réessayer</button></p>}
      {!loading && !error && !visible.length && <p>Aucune classe correspondante.</p>}
      {cycles.map(group => {
        const items = visible.filter(item => item.cycle === group);
        return items.length > 0 && <div key={group} className="catalog-group">
          <h3>{group}</h3>
          {items.map(item => <details key={item.id} className="catalog-class">
            <summary>{item.name} · {item.academicYear}</summary>
            <p className="muted">{item.status}</p>
            <ol>{item.subjects.map(subject => <li key={subject.id}>{subject.name}{subject.coefficient !== null && ` · Coef. ${subject.coefficient}`}{subject.topics && <details><summary>Programme publié</summary><p>{subject.description}</p><ol>{subject.topics.split("\n").filter(Boolean).map((topic,i)=><li key={i}>{topic}</li>)}</ol></details>}</li>)}</ol>
          </details>)}
        </div>;
      })}
    </div>
  </section>;
}
