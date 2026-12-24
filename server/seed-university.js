import db from './db.js';
import { modulesByField } from './university-modules.js';
import { createHash } from 'node:crypto';
const year = process.argv[2] || '2026-2027';
if (!/^\d{4}-\d{4}$/.test(year)) throw new Error('Année invalide');
// Filières recensées dans les offres de formation de l’UMNG.
// Les unités proposées restent à valider par chaque établissement.
const offers = [
  ['Droit', 'L', ['Droit des affaires', 'Études judiciaires', 'Études financières', 'Droit privé', 'Administration publique', 'Études internationales et communautaires', 'Droit public']],
  ['Droit', 'M', ['Droit privé', 'Droit public', 'Administration publique et gestion des collectivités locales', 'Droit des affaires']],
  ['Droit', 'D', ['Droit privé et sciences criminelles', 'Droit public et sciences politiques']],
  ['Lettres et sciences humaines', 'L', ['Langue et littérature françaises', 'Littératures et civilisations', 'Sciences du langage', 'Langues vivantes étrangères', 'Sciences et techniques de la communication', 'Psychologie', 'Philosophie', 'Sociologie', 'Histoire', 'Géographie', 'Arts du spectacle', 'Arts plastiques', 'Anthropologie']],
  ['Lettres et sciences humaines', 'M', ['Sciences du langage et lettres', 'Communication et langues vivantes étrangères', 'Sciences humaines et sociales', 'Histoire', 'Géographie', 'Arts du spectacle']],
  ['Lettres et sciences humaines', 'D', ['Espace littéraire, linguistique et civilisations', 'Histoire', 'Géographie', 'Philosophie', 'Arts du spectacle et arts plastiques', 'Anthropologie']],
  ['Économie', 'L', ['Économie des ressources naturelles et de l’environnement', 'Économie monétaire et financière', 'Économie internationale', 'Économie publique', 'Économie du développement', 'Économie de l’entreprise', 'Économie quantitative']],
  ['Économie', 'M', ['Économie et organisations de l’entreprise', 'Entrepreneuriat et innovation', 'Économie du développement', 'Économétrie appliquée', 'Évaluation du développement', 'Assurance et techniques de prévision', 'Économie internationale', 'Économie publique', 'Économie de l’environnement', 'Monnaie, finance et banque']],
  ['Économie', 'D', ['Économie appliquée']],
  ['Sciences', 'L', ['Biologie', 'Chimie', 'Géologie', 'Mathématiques', 'Physique', 'Analyse et mesure scientifique', 'Assurance et contrôle qualité', 'Informatique et réseaux', 'Management environnemental', 'Qualité, hygiène et sécurité']],
  ['Sciences', 'M', ['Sciences biologiques', 'Sciences physiques et chimiques', 'Géosciences', 'Mathématiques', 'Sciences des matériaux et énergies', 'Écotechnologie et biosanté', 'Transformation alimentaire des agroressources', 'Informatique', 'Génie logiciel', 'Intelligence artificielle', 'Systèmes d’information et bases de données', 'Administration des systèmes et réseaux', 'Management environnemental', 'Qualité, hygiène et sécurité', 'Analyse, mesure, calcul et instrumentation']],
  ['Sciences', 'D', ['Sciences biologiques', 'Sciences physiques et chimiques', 'Géosciences', 'Mathématiques', 'Sciences des matériaux et énergies', 'Écotechnologie et biosanté', 'Transformation alimentaire des agroressources']],
  ['Santé', 'L', ['Sciences infirmières', 'Santé publique', 'Sciences biomédicales']],
  ['Santé', 'M', ['Sciences infirmières et sages-femmes', 'Santé publique', 'Santé et biologie humaines']],
  ['Santé', 'D', ['Santé et biologie humaines']],
  ['Agronomie et foresterie', 'L', ['Économie rurale', 'Écotourisme', 'Production végétale', 'Production et santé animales', 'Sciences et techniques forestières', 'Agronomie, forêts et environnement']],
  ['Agronomie et foresterie', 'M', ['Économie rurale', 'Écotourisme', 'Production végétale', 'Production et santé animales', 'Sciences et techniques forestières', 'Sciences agronomiques', 'Gestion de l’environnement', 'Gestion durable des forêts']],
  ['Agronomie et foresterie', 'D', ['Sciences agronomiques', 'Sciences forestières']],
  ['Polytechnique', 'L', ['Génie civil', 'Maintenance industrielle', 'Électrotechnique et électronique de puissance', 'Génie industriel alimentaire', 'Contrôle qualité des aliments', 'Électronique et télécommunications']],
  ['Polytechnique', 'M', ['Mécanique, énergétique et ingénierie', 'Électrotechnique et électronique', 'Génie des procédés industriels', 'Ingénierie moléculaire et sensorielle des aliments', 'Génie pétrolier', 'Génie civil', 'Électromécanique', 'Industrie agroalimentaire', 'Télécommunications']],
  ['Polytechnique', 'D', ['Mécanique, énergétique et ingénierie', 'Électrotechnique et électronique', 'Génie des procédés industriels', 'Ingénierie moléculaire et sensorielle des aliments']],
  ['Formation des enseignants', 'L', ['Mathématiques', 'Physique-chimie', 'Histoire-géographie', 'Philosophie et éducation civique', 'Anglais', 'Français', 'Sciences de la vie et de la Terre', 'Sciences de l’éducation']],
  ['Formation des enseignants', 'M', ['Mathématiques', 'Physique-chimie', 'Histoire-géographie', 'Philosophie et éducation civique', 'Anglais', 'Français', 'Sciences de la vie et de la Terre', 'Sciences de l’éducation']],
  ['Formation des enseignants', 'D', ['Sciences de l’éducation']],
  ['Gestion', 'L', ['Économie et gestion', 'Comptabilité, contrôle et audit', 'Assurances, banques et finances', 'Commerce, distribution et achats', 'Administration des affaires']],
  ['Gestion', 'M', ['Comptabilité, contrôle et audit', 'Finances et développement des entreprises', 'Entrepreneuriat et management', 'Marketing management']],
  ['Gestion', 'T', ['Comptabilité et gestion des organisations','Marketing et unités commerciales','Commerce international','Gestion, logistique et transport']],
  ['Polytechnique', 'I', ['Génie pétrolier','Génie civil','Électromécanique','Industrie agroalimentaire','Télécommunications']],
  ['Santé', 'S', ['Hépato-gastro-entérologie','Cardiologie','Pédiatrie','Gynécologie et obstétrique','Cancérologie','Chirurgie générale','Hématologie clinique','Anatomie et cytologie pathologiques']],
  ['Santé', 'U', ['Gériatrie']],
  ['Administration et magistrature', 'C', ['Administrations générales','Administration de l’éducation nationale','Administration du tourisme','Diplomatie','Douanes','Impôts','Budget','Trésor','Commerce','Inspection du travail','Développement social','Greffe','Magistrature','Barreau']],
  ['Éducation physique', 'L', ['Sport et éducation physique', 'Supervision sportive']],
  ['Éducation physique', 'M', ['Sport et éducation physique', 'Supervision sportive']],
];
const familyModules = {
  'Droit': ['Introduction au droit', 'Méthodologie juridique', 'Institutions et procédures'],
  'Lettres et sciences humaines': ['Méthodologie des sciences humaines', 'Analyse des textes et des sociétés', 'Méthodes d’enquête'],
  'Économie': ['Microéconomie', 'Macroéconomie', 'Statistique et économétrie'],
  'Sciences': ['Méthodes scientifiques', 'Analyse quantitative', 'Travaux pratiques'],
  'Santé': ['Anatomie et physiologie', 'Santé publique', 'Méthodologie clinique'],
  'Agronomie et foresterie': ['Biologie végétale', 'Pédologie', 'Écologie et ressources naturelles'],
  'Polytechnique': ['Mathématiques appliquées', 'Mécanique et matériaux', 'Travaux pratiques d’ingénierie'],
  'Formation des enseignants': ['Didactique', 'Psychopédagogie', 'Évaluation des apprentissages', 'Stage pratique'],
  'Gestion': ['Comptabilité', 'Économie générale', 'Management'],
  'Éducation physique': ['Physiologie', 'Didactique sportive', 'Entraînement sportif', 'Stage pratique'],
  'Administration et magistrature': ['Droit administratif','Finances publiques','Administration publique','Procédure']
};
const connection = await db.getConnection();
try {
  await connection.beginTransaction();
  // Les anciennes propositions générales sont archivées uniquement si elles ne sont utilisées.
  const [old] = await connection.query(`UPDATE classes c JOIN catalog_classes cc ON cc.class_id=c.id
    SET c.active=0 WHERE c.cycle='Université' AND c.academic_year=? AND cc.source_status='Proposition universitaire à valider'
    AND NOT EXISTS (SELECT 1 FROM students s WHERE s.class_id=c.id)
    AND NOT EXISTS (SELECT 1 FROM assessments a WHERE a.class_id=c.id)
    AND NOT EXISTS (SELECT 1 FROM teacher_assignments t WHERE t.class_id=c.id)`, [year]);
  let count = 0;
  const ids = new Map();
  for (const [family, degree, fields] of offers) {
    for (const field of fields) {
      const levels = ({ L:['Licence 1','Licence 2','Licence 3'], M:['Master 1','Master 2'],
        D:['Doctorat 1','Doctorat 2','Doctorat 3'], T:['DUT 1','DUT 2'],
        I:['Ingénieur 1','Ingénieur 2','Ingénieur 3','Ingénieur 4','Ingénieur 5'],
        S:['DES'], U:['Diplôme universitaire'], C:['Cycle I','Cycle II','Cycle III'] })[degree];
      for (const level of levels) {
        const name = `${level} — ${field}`;
        const [found] = await connection.execute('SELECT id FROM classes WHERE name=? AND academic_year=?', [name, year]);
        let id = found[0]?.id;
        if (!id) {
          const [result] = await connection.execute("INSERT INTO classes (name,cycle,academic_year) VALUES (?,'Université',?)", [name,year]);
          id = result.insertId;
        }
        const order = 1000 + count++;
        await connection.execute("INSERT INTO catalog_classes (class_id,sort_order,source_status) VALUES (?,?,'Filière UMNG, unités à valider') ON DUPLICATE KEY UPDATE sort_order=VALUES(sort_order),source_status=VALUES(source_status)", [id,order]);
        const modules = degree === 'D' ? ['Méthodologie de la recherche','Séminaire doctoral',`Recherche en ${field}`]
          : [...new Set([...(modulesByField[field] || [...familyModules[family], `Études de ${field}`]).slice(
      level === 'Licence 1' ? 0 : level === 'Licence 2' ? 1 : 2,
      level === 'Licence 1' ? 3 : undefined),
      ...(degree === 'M' ? ['Méthodologie de la recherche','Mémoire ou projet'] : [])])];
        for (const [position, module] of modules.entries()) {
          let subjectId = ids.get(module);
          if (!subjectId) {
            const [matches] = await connection.execute('SELECT id FROM subjects WHERE name=? LIMIT 1', [module]);
            subjectId = matches[0]?.id;
            if (!subjectId) {
              const code = 'CG-' + createHash('sha256').update(module).digest('hex').slice(0,16).toUpperCase();
              const [result] = await connection.execute('INSERT INTO subjects (code,name) VALUES (?,?)', [code,module]);
              subjectId = result.insertId;
            }
            ids.set(module,subjectId);
          }
          await connection.execute('INSERT INTO class_subjects (class_id,subject_id,sort_order) VALUES (?,?,?) ON DUPLICATE KEY UPDATE sort_order=VALUES(sort_order)', [id,subjectId,position+1]);
        }
      }
    }
  }
  // Le cursus de médecine suit une durée propre.
  for (let n=1;n<=7;n++) {
    const name = `Médecine — Année ${n}`;
    const [found] = await connection.execute('SELECT id FROM classes WHERE name=? AND academic_year=?', [name,year]);
    let id=found[0]?.id;
    if (!id) {
      const [result]=await connection.execute("INSERT INTO classes (name,cycle,academic_year) VALUES (?,'Université',?)",[name,year]);
      id=result.insertId;
    }
    await connection.execute("INSERT INTO catalog_classes (class_id,sort_order,source_status) VALUES (?,?,'Cursus médical, unités à valider') ON DUPLICATE KEY UPDATE sort_order=VALUES(sort_order)",[id,2000+n]);
    const modules = n<=2 ? ['Anatomie','Physiologie','Biochimie','Biologie cellulaire'] : n<=4 ? ['Sémiologie','Pathologie','Pharmacologie','Santé publique'] : ['Médecine clinique','Stages hospitaliers','Santé publique','Méthodologie de la recherche'];
    for (const [pos,module] of modules.entries()) {
      const [matches]=await connection.execute('SELECT id FROM subjects WHERE name=? LIMIT 1',[module]);
      let subjectId=matches[0]?.id;
      if (!subjectId) {
        const code='CG-'+createHash('sha256').update(module).digest('hex').slice(0,16).toUpperCase();
        const [result]=await connection.execute('INSERT INTO subjects (code,name) VALUES (?,?)',[code,module]);
        subjectId=result.insertId;
      }
      await connection.execute('INSERT INTO class_subjects (class_id,subject_id,sort_order) VALUES (?,?,?) ON DUPLICATE KEY UPDATE sort_order=VALUES(sort_order)',[id,subjectId,pos+1]);
    }
  }
  await connection.commit();
  console.log(`${old.affectedRows} anciennes propositions archivées, ${count+7} niveaux universitaires détaillés.`);
} catch(error) { await connection.rollback(); throw error; }
finally { connection.release(); await db.end(); }
