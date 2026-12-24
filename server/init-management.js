import { readFile } from 'node:fs/promises';
import db from './db.js';
try {
  const sql=await readFile(new URL('./management-schema.sql',import.meta.url),'utf8');
  for(const statement of sql.split(';').map(s=>s.trim()).filter(Boolean)) await db.query(statement);
  const [[{total}]]=await db.query('SELECT COUNT(*) AS total FROM schools');
  if(!Number(total)) await db.query("INSERT INTO schools (name) VALUES ('Établissement à renseigner')");
  await db.query('INSERT IGNORE INTO school_classes (class_id,school_id) SELECT c.id,(SELECT MIN(id) FROM schools) FROM classes c');
  console.log('Modules administratifs initialisés.');
} finally {await db.end();}
