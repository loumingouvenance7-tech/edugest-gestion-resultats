import db from './db.js';
const year=process.argv[2]||'2026-2027';
const french={
  'CP1':['Comprendre et reformuler une consigne orale','Reconnaître les correspondances entre sons et lettres','Lire des mots et des phrases simples','Tracer et copier des mots'],
  'CP2':['Lire un texte court et en dégager le sens','Produire des phrases simples','Identifier le nom et le déterminant','Accorder le groupe nominal au singulier et au pluriel'],
  'CE1':['Lire et raconter un récit court','Identifier les constituants de la phrase','Employer les temps usuels','Rédiger un paragraphe simple'],
  'CE2':['Comprendre un récit et un texte documentaire','Identifier les classes de mots','Accorder le sujet et le verbe','Rédiger et réviser un texte court'],
  'CM1':['Lire différents types de textes','Étudier les fonctions dans la phrase','Conjuguer les verbes aux temps usuels','Produire un récit organisé'],
  'CM2':['Comprendre et résumer un texte','Analyser les propositions et les fonctions','Consolider les accords et la conjugaison','Rédiger un texte cohérent et le relire'],
  '6e':['Lire des récits et des textes documentaires','Étudier la phrase et les classes grammaticales','Enrichir le vocabulaire','Produire un récit bref'],
  '5e':['Lire des récits et des textes poétiques','Étudier les fonctions grammaticales','Employer les temps du récit','Rédiger une description'],
  '4e':['Lire des textes narratifs et théâtraux','Analyser les expansions et les propositions','Étudier les discours rapportés','Rédiger un texte argumenté court'],
  '3e':['Analyser des textes littéraires','Étudier l’argumentation','Consolider la syntaxe et les accords','Préparer une rédaction structurée']
};
const topics={
  'Mathématiques':['Nombres et calcul','Grandeurs et mesures','Géométrie','Résolution de problèmes'],
  'Sciences de la vie et de la Terre':['Êtres vivants et milieux','Fonctions du vivant','Environnement et santé'],
  'Sciences physiques':['Mesures et expériences','Matière et transformations','Énergie et phénomènes physiques'],
  'Histoire':['Repères chronologiques','Histoire du Congo et de l’Afrique','Étude de documents'],
  'Géographie':['Lecture de cartes','Milieux et populations','Géographie du Congo et de l’Afrique'],
  'Histoire-Géographie':['Repères historiques','Étude de documents','Cartographie','Territoires du Congo et du monde'],
  'Anglais':['Compréhension orale','Expression orale','Lecture de textes courts','Production écrite'],
  'Éducation civique et morale':['Vie collective','Droits et devoirs','Institutions et citoyenneté'],
  'Éducation physique et sportive':['Motricité et coordination','Activités athlétiques','Jeux collectifs','Santé et pratique sportive'],
  'Arts plastiques':['Observation et création','Couleurs et formes','Techniques graphiques'],
  'Éducation musicale':['Écoute musicale','Rythme','Pratique vocale'],
  'Informatique':['Représentation de l’information','Outils numériques','Production de documents'],
  'Technologie':['Objets techniques','Matériaux','Étude de systèmes techniques'],
  'Philosophie':['Questions philosophiques','Argumentation','Explication de texte','Dissertation'],
  'Droit':['Sources du droit','Institutions','Obligations et contrats'],
  'Économie générale':['Agents économiques','Production et échanges','Monnaie et financement'],
  'Comptabilité':['Principes comptables','Enregistrement des opérations','Bilan et résultat']
};
try {
  const [rows]=await db.execute(`SELECT c.id AS class_id,c.name AS class_name,c.cycle,s.id AS subject_id,s.name
    FROM classes c JOIN class_subjects cs ON cs.class_id=c.id JOIN subjects s ON s.id=cs.subject_id
    WHERE c.academic_year=? AND c.cycle IN ('Primaire','Collège','Lycée') AND c.active=1`,[year]);
  let count=0;
  for(const row of rows) {
    const lines=row.name==='Français' ? (french[row.class_name] || ['Lecture et analyse de textes','Étude de la langue','Expression orale','Production écrite et argumentation']) : topics[row.name];
    if(!lines) continue;
    const [result]=await db.execute(`INSERT IGNORE INTO class_subject_programs (class_id,subject_id,description,topics,published)
      VALUES (?,?,?,?,0)`,[row.class_id,row.subject_id,`Proposition pédagogique pour ${row.class_name} · ${row.name}. À vérifier avec le guide ministériel en vigueur.`,lines.join('\n')]);
    count+=result.affectedRows;
  }
  console.log(`${count} propositions de programmes ajoutées en brouillon.`);
} finally {await db.end();}
