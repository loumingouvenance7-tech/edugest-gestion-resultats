import { createRequire } from 'node:module';
import { request } from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(new URL('../server/package.json', import.meta.url));
const express = require('express');
const port = Number(process.env.PORT || 4173);
const apiPort = Number(process.env.API_PORT || 5001);
const api = spawn(process.execPath, [path.join(root, 'server/server.js')], {
  cwd: path.join(root, 'server'),
  env: { ...process.env, PORT: String(apiPort) },
  stdio: 'inherit',
});
const app = express();
app.use('/api', (req, res) => {
  const upstream = request({
    hostname: '127.0.0.1', port: apiPort,
    path: req.originalUrl, method: req.method, headers: req.headers,
  }, response => {
    res.writeHead(response.statusCode || 502, response.headers);
    response.pipe(res);
  });
  upstream.on('error', () => {
    if (!res.headersSent) res.status(503).json({ success: false, message: 'API indisponible.' });
    else res.end();
  });
  req.pipe(upstream);
});
app.use(express.static(path.join(root, 'dist')));
app.get(/.*/, (_req, res) => res.sendFile(path.join(root, 'dist/index.html')));
const server = app.listen(port, process.env.BIND_HOST || '0.0.0.0', () => {
  console.log('EduGest interface disponible sur le port ' + port);
});
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  api.kill();
  server.close(() => process.exit(code));
  setTimeout(() => process.exit(code), 5000).unref();
}
api.on('exit', code => { if (!stopping) stop(code || 1); });
process.on('SIGTERM', () => stop());
process.on('SIGINT', () => stop());
