import db from './db.js';
import { createHash } from 'node:crypto';
const year = process.argv[2] || '2026-2027';
const extras = {
  E: ['Sciences et techniques', ['Sciences physiques','Dessin technique','Technologie']],
  F1: ['Fabrication mécanique', ['Mécanique appliquée','Construction mécanique','Automatisme','Technologie générale','Études de fabrication']],
  F2: ['Électronique', ['Électronique','Électrotechnique','Automatisme','Technologie générale']],
  F3: ['Électrotechnique', ['Électrotechnique','Électronique','Automatisme','Technologie générale']],
  F4: ['Génie civil', ['Construction et dessin du bâtiment','Résistance des matériaux','Technologie générale','Études de prix']],
  G1: ['Techniques administratives', ['Droit','Économie générale','Vie d’entreprise','Techniques administratives','Dactylographie']],
  G2: ['Gestion', ['Droit','Économie générale','Comptabilité','Mathématiques financières','Statistique','Vie d’entreprise']],
  G3: ['Techniques commerciales', ['Droit','Économie générale','Comptabilité','Techniques commerciales','Vie d’entreprise']],
  'B/G': ['Économie', ['Économie générale','Mathématiques financières','Statistique','Comptabilité']],
  R1: ['Production végétale', ['Agronomie','Production végétale','Biologie appliquée']],
  R2: ['Production animale', ['Zootechnie','Production animale','Alimentation animale']],
  R3: ['Production et santé animales', ['Zootechnie','Production animale','Santé animale']],
  R4: ['Machinisme agricole', ['Mécanique agricole','Technologie générale','Agronomie']],
  R5: ['Économie et gestion agricole', ['Économie rurale','Gestion agricole','Comptabilité']],
  R6: ['Génie rural', ['Hydraulique agricole','Topographie','Construction rurale']],
};
const common = ['Français','Mathématiques','Histoire-Géographie','Anglais','Éducation civique et morale','Éducation physique et sportive'];
const collegeWeights = {
  'Français': 4, 'Mathématiques': 4, 'Sciences de la vie et de la Terre': 3,
  'Sciences physiques': 3, 'Histoire-Géographie': 3, 'Anglais': 2,
  'Éducation civique et morale': 1, 'Éducation physique et sportive': 2,
  'Arts plastiques': 1, 'Éducation musicale': 1, 'Technologie': 2, 'Informatique': 1,
  'Langues nationales': 1, 'Travaux manuels': 1
};
const trackWeights = {
  A: { 'Français': 5, 'Philosophie': 5, 'Anglais': 4, 'Mathématiques': 3, 'Histoire-Géographie': 3, 'Deuxième langue vivante': 3 },
  C: { 'Mathématiques': 5, 'Sciences physiques': 5, 'Sciences de la vie et de la Terre': 4, 'Français': 3, 'Philosophie': 3 },
  D: { 'Sciences de la vie et de la Terre': 5, 'Sciences physiques': 5, 'Mathématiques': 4, 'Français': 3, 'Philosophie': 3 },
  E: { 'Mathématiques': 5, 'Sciences physiques': 5, 'Dessin technique': 4, 'Technologie': 4 },
  F1: { 'Mathématiques': 4, 'Mécanique appliquée': 3, 'Construction mécanique': 5, 'Études de fabrication': 4 },
  F2: { 'Mathématiques': 4, 'Électronique': 5, 'Électrotechnique': 3, 'Automatisme': 3 },
  F3: { 'Mathématiques': 4, 'Électrotechnique': 5, 'Électronique': 3, 'Automatisme': 3 },
  F4: { 'Mathématiques': 4, 'Construction et dessin du bâtiment': 5, 'Résistance des matériaux': 4, 'Études de prix': 3 },
  G1: { 'Techniques administratives': 5, 'Droit': 3, 'Vie d’entreprise': 3, 'Dactylographie': 2 },
  G2: { 'Comptabilité': 5, 'Mathématiques financières': 3, 'Statistique': 2, 'Droit': 3, 'Vie d’entreprise': 3 },
  G3: { 'Techniques commerciales': 5, 'Comptabilité': 3, 'Droit': 3, 'Vie d’entreprise': 3 },
  'B/G': { 'Économie générale': 5, 'Mathématiques': 4, 'Statistique': 3, 'Comptabilité': 3 },
  R1: { 'Production végétale': 5, 'Agronomie': 4 },
  R3: { 'Production animale': 5, 'Santé animale': 4, 'Zootechnie': 4 },
  R4: { 'Mécanique agricole': 5, 'Technologie générale': 4 },
  R5: { 'Gestion agricole': 5, 'Économie rurale': 4, 'Comptabilité': 3 }
};
async function subject(connection, name) {
  const [rows] = await connection.execute('SELECT id FROM subjects WHERE name=? LIMIT 1',[name]);
  if (rows[0]) return rows[0].id;
  const code='CG-'+createHash('sha256').update(name).digest('hex').slice(0,16).toUpperCase();
  const [result]=await connection.execute('INSERT INTO subjects (code,name) VALUES (?,?)',[code,name]);
  return result.insertId;
}
try {
  const [columns] = await db.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='class_subjects' AND COLUMN_NAME='coefficient'");
  if (!columns.length) await db.query('ALTER TABLE class_subjects ADD COLUMN coefficient DECIMAL(6,2) NULL');
  const c=await db.getConnection();
  try {
    await c.beginTransaction();
    const nursery = ['Éveil sensoriel','Langage et communication','Motricité','Socialisation et hygiène','Musique et chant'];
    for (const [index,name] of ['Garderie — moins de 1 an','Garderie — 1 à 2 ans','Garderie — 2 à 3 ans'].entries()) {
      const [found]=await c.execute('SELECT id FROM classes WHERE name=? AND academic_year=?',[name,year]);
      let id=found[0]?.id;
      if (!id) {
        const [r]=await c.execute("INSERT INTO classes (name,cycle,academic_year) VALUES (?,'Petite enfance',?)",[name,year]);
        id=r.insertId;
      }
      await c.execute("INSERT INTO catalog_classes (class_id,sort_order,source_status) VALUES (?,?,'Tranches d’âge indicatives') ON DUPLICATE KEY UPDATE sort_order=VALUES(sort_order)",[id,index+1]);
      for (const [pos,s] of nursery.entries())
        await c.execute('INSERT IGNORE INTO class_subjects (class_id,subject_id,sort_order) VALUES (?,?,?)',[id,await subject(c,s),pos+1]);
    }
    await c.execute("UPDATE catalog_classes cc JOIN classes c ON c.id=cc.class_id SET cc.sort_order=4 WHERE c.name='Garderie' AND c.academic_year=?",[year]);
    const [primary]=await c.execute("SELECT c.id FROM classes c JOIN catalog_classes cc ON cc.class_id=c.id WHERE c.cycle IN ('Primaire','Collège') AND c.academic_year=?",[year]);
    for (const item of primary) {
      const id=await subject(c,'Langues nationales');
      await c.execute('INSERT IGNORE INTO class_subjects (class_id,subject_id,sort_order) VALUES (?,?,99)',[item.id,id]);
    }
    for (const [level,offset] of [['Seconde',0],['Première',100],['Terminale',200]]) {
      for (const [code,[label,specific]] of Object.entries(extras)) {
        if (level==='Seconde' && !['E','F1','F2','F3','F4','G1','G2','G3'].includes(code)) continue;
        const name=`${level} ${code} — ${label}`;
        const [found]=await c.execute('SELECT id FROM classes WHERE name=? AND academic_year=?',[name,year]);
        let id=found[0]?.id;
        if (!id) {
          const [r]=await c.execute("INSERT INTO classes (name,cycle,academic_year) VALUES (?,'Lycée',?)",[name,year]);
          id=r.insertId;
        }
        const [existing]=await c.execute('SELECT class_id FROM catalog_classes WHERE class_id=?',[id]);
        if (!existing.length) {
          await c.execute("INSERT INTO catalog_classes (class_id,sort_order,source_status) VALUES (?,?,'Série technique, à confirmer')",[id,40+offset+Object.keys(extras).indexOf(code)]);
          for (const [pos,name] of [...new Set([...common,...specific])].entries()) {
            await c.execute('INSERT IGNORE INTO class_subjects (class_id,subject_id,sort_order) VALUES (?,?,?)',[id,await subject(c,name),pos+1]);
          }
        }
      }
    }
    const [classes]=await c.execute("SELECT c.id,c.name,c.cycle FROM classes c JOIN catalog_classes cc ON cc.class_id=c.id WHERE c.academic_year=? AND c.cycle IN ('Collège','Lycée') AND c.active=1",[year]);
    const trackOrder=['A','C','D','E','F1','F2','F3','F4','G1','G2','G3','B/G','R1','R2','R3','R4','R5','R6'];
    for (const item of classes) {
      const match=item.name.match(/^(Seconde|Première|Terminale) (\S+) —/);
      const code=match?.[2];
      if (match && trackOrder.includes(code)) {
        const order=40+['Seconde','Première','Terminale'].indexOf(match[1])*100+trackOrder.indexOf(code);
        await c.execute('UPDATE catalog_classes SET sort_order=? WHERE class_id=?',[order,item.id]);
      } else if (item.name==='Seconde générale') {
        await c.execute('UPDATE catalog_classes SET sort_order=35 WHERE class_id=?',[item.id]);
      }
      const [subjects]=await c.execute('SELECT s.id,s.name FROM class_subjects cs JOIN subjects s ON s.id=cs.subject_id WHERE cs.class_id=?',[item.id]);
      for (const s of subjects) {
        const coefficient=item.cycle==='Collège' ? (collegeWeights[s.name] || 2)
          : (trackWeights[code]?.[s.name] || collegeWeights[s.name] || (s.name==='Philosophie' ? 3 : 2));
        await c.execute('UPDATE class_subjects SET coefficient=? WHERE class_id=? AND subject_id=? AND coefficient IS NULL',[coefficient,item.id,s.id]);
      }
      await c.execute("UPDATE catalog_classes SET source_status='Coefficients pédagogiques proposés, à valider' WHERE class_id=?",[item.id]);
    }
    await c.commit();
    console.log(`${classes.length} classes du collège et du lycée pondérées.`);
  } catch(error) { await c.rollback(); throw error; }
  finally { c.release(); }
} finally { await db.end(); }
