import dotenv from 'dotenv';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: fileURLToPath(new URL('./.env', import.meta.url)) });

function askHidden(prompt) {
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    const output = process.stdout;
    if (!input.isTTY || !output.isTTY) return reject(new Error('Lancez cette commande dans un terminal interactif.'));
    output.write(prompt);
    let value = '';
    input.setRawMode(true);
    input.resume();
    const onData = chunk => {
      const char = chunk.toString('utf8');
      if (char === '\u0003') { cleanup(); reject(new Error('Opération annulée.')); return; }
      if (char === '\r' || char === '\n') { cleanup(); output.write('\n'); resolve(value); return; }
      if (char === '\u007f' || char === '\b') value = value.slice(0, -1);
      else if (char >= ' ' && char !== '\u001b') value += char;
    };
    function cleanup() { input.off('data', onData); input.setRawMode(false); input.pause(); }
    input.on('data', onData);
  });
}

let connection;
try {
  const fullName = (await askHidden('Nom complet de l’administrateur : ')).trim();
  const email = (await askHidden('E-mail administrateur : ')).trim().toLowerCase();
  const password = await askHidden('Mot de passe (14 caractères minimum) : ');
  if (fullName.length < 2 || fullName.length > 160) throw new Error('Le nom doit contenir de 2 à 160 caractères.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 190) throw new Error('Adresse e-mail invalide.');
  if (password.length < 14 || password.length > 72) throw new Error('Le mot de passe doit contenir de 14 à 72 caractères.');
  connection = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME, charset: 'utf8mb4' });
  const [existing] = await connection.execute('SELECT id FROM users WHERE role=\'admin\' LIMIT 1');
  if (existing.length) throw new Error('Un compte administrateur existe déjà. Aucun changement effectué.');
  const hash = await bcrypt.hash(password, 12);
  await connection.execute('INSERT INTO users (full_name,email,password_hash,role,must_change_password) VALUES (?,?,?,\'admin\',0)', [fullName, email, hash]);
  console.log('Compte administrateur créé. Conservez vos identifiants dans un gestionnaire de mots de passe.');
} catch (error) {
  console.error(error.message || 'Création impossible.');
  process.exitCode = 1;
} finally {
  if (connection) await connection.end();
}
