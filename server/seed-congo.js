import db from './db.js';
import { createHash } from 'node:crypto';

const year = process.argv[2] || '2026-2027';
if (!/^\d{4}-\d{4}$/.test(year)) throw new Error('Année invalide');
const entries = [];
const add = (name, cycle, subjects, status = 'Liste indicative') =>
  entries.push({ name, cycle, subjects: [...new Set(subjects)], status });
const early = ['Langage et communication', 'Activités logico-mathématiques', 'Découverte du milieu', 'Motricité', 'Arts plastiques', 'Musique et chant', 'Socialisation et hygiène'];
add('Garderie', 'Petite enfance', ['Éveil sensoriel', 'Langage et communication', 'Motricité', 'Socialisation et hygiène', 'Musique et chant']);
for (const name of ['Petite section', 'Moyenne section', 'Grande section']) add(name, 'Préscolaire', early);
const primary = ['Français', 'Mathématiques', 'Sciences de la vie et de la Terre', 'Histoire', 'Géographie', 'Éducation civique et morale', 'Éducation physique et sportive', 'Arts plastiques', 'Musique et chant', 'Travaux manuels'];
for (const name of ['CP1', 'CP2', 'CE1', 'CE2', 'CM1', 'CM2']) add(name, 'Primaire', primary);
const college = ['Français', 'Mathématiques', 'Sciences de la vie et de la Terre', 'Sciences physiques', 'Histoire-Géographie', 'Anglais', 'Éducation civique et morale', 'Éducation physique et sportive', 'Arts plastiques', 'Éducation musicale', 'Technologie', 'Informatique'];
for (const name of ['6e', '5e', '4e', '3e']) add(name, 'Collège', college);
const common = ['Français', 'Mathématiques', 'Histoire-Géographie', 'Anglais', 'Éducation civique et morale', 'Éducation physique et sportive'];
add('Seconde générale', 'Lycée', [...common, 'Sciences physiques', 'Sciences de la vie et de la Terre', 'Deuxième langue vivante', 'Informatique']);
const tracks = {
  A: ['Lettres et philosophie', ['Philosophie', 'Deuxième langue vivante']],
  C: ['Sciences et mathématiques', ['Sciences physiques', 'Sciences de la vie et de la Terre', 'Philosophie']],
  D: ['Sciences expérimentales', ['Sciences physiques', 'Sciences de la vie et de la Terre', 'Philosophie']],
  E: ['Sciences et techniques', ['Sciences physiques', 'Dessin technique', 'Technologie', 'Philosophie']],
  F1: ['Fabrication mécanique', ['Mécanique appliquée', 'Construction mécanique', 'Automatisme', 'Technologie générale', 'Études de fabrication']],
  F2: ['Électronique', ['Électronique', 'Électrotechnique', 'Automatisme', 'Technologie générale']],
  F3: ['Électrotechnique', ['Électrotechnique', 'Électronique', 'Automatisme', 'Technologie générale']],
  F4: ['Génie civil', ['Construction et dessin du bâtiment', 'Résistance des matériaux', 'Technologie générale', 'Études de prix']],
  G1: ['Techniques administratives', ['Droit', 'Économie générale', 'Vie d’entreprise', 'Techniques administratives', 'Dactylographie']],
  G2: ['Gestion', ['Droit', 'Économie générale', 'Comptabilité', 'Mathématiques financières', 'Statistique', 'Vie d’entreprise']],
  G3: ['Techniques commerciales', ['Droit', 'Économie générale', 'Comptabilité', 'Techniques commerciales', 'Vie d’entreprise']],
};
for (const level of ['Seconde', 'Première', 'Terminale']) {
  for (const [code, [label, specific]] of Object.entries(tracks)) {
    if (level === 'Seconde' && !['A','C','D'].includes(code)) continue;
    add(`${level} ${code} — ${label}`, 'Lycée', [...common, ...specific]);
  }
}
const ddl = [
  `CREATE TABLE IF NOT EXISTS catalog_classes (
    class_id BIGINT UNSIGNED NOT NULL PRIMARY KEY, sort_order INT NOT NULL,
    source_status VARCHAR(100) NOT NULL,
    FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS class_subjects (
    class_id BIGINT UNSIGNED NOT NULL, subject_id BIGINT UNSIGNED NOT NULL,
    sort_order INT NOT NULL, PRIMARY KEY (class_id, subject_id),
    FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE,
    FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`
];
try {
  for (const sql of ddl) await db.query(sql);
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    let links = 0;
    const subjectIds = new Map();
    for (const [index, entry] of entries.entries()) {
      const [classes] = await connection.execute('SELECT id FROM classes WHERE name=? AND academic_year=?', [entry.name, year]);
      let classId = classes[0]?.id;
      if (!classId) {
        const [result] = await connection.execute('INSERT INTO classes (name,cycle,academic_year) VALUES (?,?,?)', [entry.name, entry.cycle, year]);
        classId = result.insertId;
      }
      await connection.execute('INSERT INTO catalog_classes (class_id,sort_order,source_status) VALUES (?,?,?) ON DUPLICATE KEY UPDATE sort_order=VALUES(sort_order),source_status=VALUES(source_status)', [classId, index + 1, entry.status]);
      for (const [position, name] of entry.subjects.entries()) {
        let subjectId = subjectIds.get(name);
        if (!subjectId) {
          const [subjects] = await connection.execute('SELECT id FROM subjects WHERE name=? LIMIT 1', [name]);
          subjectId = subjects[0]?.id;
          if (!subjectId) {
            const code = 'CG-' + createHash('sha256').update(name).digest('hex').slice(0, 16).toUpperCase();
            const [result] = await connection.execute('INSERT INTO subjects (code,name) VALUES (?,?)', [code, name]);
            subjectId = result.insertId;
          }
          subjectIds.set(name, subjectId);
        }
        await connection.execute('INSERT INTO class_subjects (class_id,subject_id,sort_order) VALUES (?,?,?) ON DUPLICATE KEY UPDATE sort_order=VALUES(sort_order)', [classId, subjectId, position + 1]);
        links++;
      }
    }
    await connection.commit();
    console.log(`${entries.length} classes, ${subjectIds.size} matières, ${links} associations pour ${year}.`);
  } catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
} finally { await db.end(); }
