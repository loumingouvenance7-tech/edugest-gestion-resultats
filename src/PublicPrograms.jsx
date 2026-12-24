import { ArrowLeft, GraduationCap } from 'lucide-react';
import { CongoCatalog } from './CongoCatalog.jsx';
import { SiteFooter } from './SiteFooter.jsx';
export function PublicPrograms({api}) {
  return <main className="public-programs"><header className="public-header">
    <a className="login-brand" href="#accueil"><span className="brand-mark"><GraduationCap size={24}/></span>EduGest</a>
    <a className="button-secondary" href="#accueil"><ArrowLeft size={16}/>Retour à l’espace</a>
  </header><section className="public-hero"><p className="eyebrow">CATALOGUE DE L’ÉTABLISSEMENT</p>
    <h1>Programmes scolaires</h1><p>Consultez les matières et les programmes propres à chaque classe.</p>
  </section><CongoCatalog api={api}/><SiteFooter /></main>;
}
