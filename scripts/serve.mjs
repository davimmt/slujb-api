#!/usr/bin/env node
// Servidor estático mínimo para testar o dist/ localmente (o GitHub Pages faz o mesmo em produção).
// Uso: node scripts/serve.mjs [pasta] [porta]
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(process.argv[2] ?? 'dist');
const PORT = Number(process.argv[3] ?? 8080);

const TIPOS = {
  '.json': 'application/json; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.jpg': 'image/jpeg',
};

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  let file = path.join(ROOT, path.normalize(decodeURIComponent(url.pathname)));
  if (!file.startsWith(ROOT)) return send(res, 403, 'text/plain', 'Forbidden');

  try {
    if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html');
    const body = await readFile(file);
    return send(res, 200, TIPOS[path.extname(file)] ?? 'application/octet-stream', body);
  } catch {
    // Como o Pages: qualquer caminho inexistente serve 404.html, com status 404.
    const pagina404 = await readFile(path.join(ROOT, '404.html')).catch(() => '<h1>404</h1>');
    return send(res, 404, 'text/html; charset=utf-8', pagina404);
  }
}).listen(PORT, () => console.log(`servindo ${ROOT} em http://localhost:${PORT}`));

function send(res, status, type, body) {
  res.writeHead(status, { 'Content-Type': type });
  res.end(body);
}
