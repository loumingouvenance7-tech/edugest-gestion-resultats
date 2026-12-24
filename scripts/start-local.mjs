import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const requireServer = createRequire(new URL('../server/package.json', import.meta.url));
requireServer('dotenv').config({ path: fileURLToPath(new URL('../server/.env', import.meta.url)), quiet: true });
const apiUrl = `http://127.0.0.1:${process.env.PORT || '5000'}`;
const siteUrl = 'http://127.0.0.1:5173';
const children = [];
let stopping = false;
const keepAlive = setInterval(() => {}, 60000);

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  clearInterval(keepAlive);
  for (const child of children) if (child.exitCode === null) child.kill();
  process.exitCode = code;
}

async function readUrl(url, timeout = 2000) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeout) });
    return { ok: response.ok, body: await response.text() };
  } catch { return null; }
}

process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());

async function main() {
  const existingApi = await readUrl(apiUrl);
  let isEduGestApi = false;
  try { isEduGestApi = JSON.parse(existingApi?.body || '{}').name === 'EduGest API'; } catch { /* another application */ }

  if (isEduGestApi) {
    console.log('API EduGest déjà active.');
  } else {
    const api = spawn(process.execPath, ['server/server.js'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    children.push(api);
    api.stdout.pipe(process.stdout);
    api.stderr.pipe(process.stderr);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Délai de démarrage de l’API dépassé.')), 15000);
      let output = '';
      api.stdout.on('data', chunk => {
        output += chunk.toString();
        if (output.includes('EduGest API prête')) { clearTimeout(timer); resolve(); }
      });
      api.once('error', error => { clearTimeout(timer); reject(error); });
      api.once('exit', code => { clearTimeout(timer); reject(new Error(`L’API s’est arrêtée (${code}). Vérifiez le port et server/.env.`)); });
    });
    api.on('exit', code => { if (!stopping) { console.error('L’API EduGest s’est arrêtée.'); stop(code || 1); } });
  }

  const existingSite = await readUrl(siteUrl);
  if (existingSite?.ok && /<title>EduGest/i.test(existingSite.body)) {
    console.log(`Interface EduGest déjà active sur ${siteUrl}`);
  } else {
    const args = ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5173', '--strictPort'];
    if (process.argv.includes('--open')) args.push('--open');
    const vite = spawn(process.execPath, args, { cwd: root, stdio: 'inherit' });
    children.push(vite);
    vite.on('error', error => { console.error('Impossible de lancer l’interface :', error.message); stop(1); });
    vite.on('exit', code => { if (!stopping) stop(code || 0); });
  }

  const health = await readUrl(`${apiUrl}/api/health`, 8000);
  if (health?.ok) console.log(`MySQL répond. Ouvrez ${siteUrl}`);
  else {
    let message;
    try { message = JSON.parse(health?.body || '{}').message; } catch { /* response unavailable */ }
    console.error(message || 'Impossible de vérifier MySQL. Consultez XAMPP et server/.env.');
  }
}

main().catch(error => { console.error(error.message); stop(1); });
