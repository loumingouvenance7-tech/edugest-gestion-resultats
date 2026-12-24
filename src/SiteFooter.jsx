import { useEffect, useState } from 'react';
import { BookOpen, ChevronRight, GraduationCap } from 'lucide-react';

export function SiteFooter({ onNavigate, role }) {
  const [year, setYear] = useState(() => new Date().getFullYear());
  useEffect(() => {
    const refresh = () => setYear(new Date().getFullYear());
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  const destinations = [
    { id: 'dashboard', label: 'Vue générale', roles: ['admin', 'teacher'] },
    { id: 'results', label: 'Mes résultats', roles: ['student'] },
    { id: 'bulletins', label: 'Bulletins & relevés', roles: ['admin'] },
    { id: 'pedagogy', label: 'Suivi pédagogique', roles: ['admin', 'teacher'] },
    { id: 'enrollments', label: 'Inscriptions & paiements', roles: ['admin'] },
  ];
  return <footer className="site-footer">
    <div className="site-footer-inner">
      <div className="footer-intro">
        <span className="footer-brand"><GraduationCap size={22} aria-hidden="true" /> EduGest</span>
        <p>Gestion académique et suivi des résultats.</p>
      </div>
      <nav className="footer-links" aria-label="Liens de pied de page">
        <strong>Accès rapides</strong>
        <div>
          <a href="#programmes"><BookOpen size={16} aria-hidden="true" /> Catalogue public</a>
          {onNavigate ? destinations.filter(item => item.roles.includes(role)).map(item =>
            <button key={item.id} type="button" onClick={() => { onNavigate(item.id); window.scrollTo({ top: 0, behavior: 'auto' }); }}>
              <ChevronRight size={15} aria-hidden="true" /> {item.label}
            </button>
          ) : <a href="#accueil"><ChevronRight size={15} aria-hidden="true" /> Retour à l’espace</a>}
        </div>
      </nav>
    </div>
    <div className="footer-bottom">© {year} EduGest · Gestion académique</div>
  </footer>;
}
