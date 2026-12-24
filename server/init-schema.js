import { readFile } from 'node:fs/promises';
import db from './db.js';

try {
  const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  const header = /^\s*CREATE DATABASE IF NOT EXISTS [^;]+;\s*USE [^;]+;/i;
  if (!header.test(schema)) throw new Error('En-tête du schéma inattendu.');
  const statements = schema.replace(header, '').split(';').map(part => part.trim()).filter(Boolean);
  for (const statement of statements) {
    if (!/^(CREATE TABLE IF NOT EXISTS|INSERT INTO app_settings)/i.test(statement)) throw new Error('Instruction inattendue dans le schéma.');
  }
  for (const statement of statements) await db.query(statement);
  const [[{total}]]=await db.query('SELECT COUNT(*) AS total FROM schools');
  if(!Number(total)) await db.query("INSERT INTO schools (name) VALUES ('Établissement à renseigner')");
  await db.query('INSERT IGNORE INTO school_classes (class_id,school_id) SELECT c.id,(SELECT MIN(id) FROM schools) FROM classes c');
  console.log('Tables EduGest initialisées dans la base configurée. Les tables existantes sont conservées.');
} catch (error) {
  console.error('Initialisation impossible :', error.code || error.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
