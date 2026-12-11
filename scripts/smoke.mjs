#!/usr/bin/env node
// Smoke test: sobe o servidor do dist/ e confere URLs reais.
// Uso: BASE_URL=http://localhost:8080 node scripts/smoke.mjs
const BASE = process.env.BASE_URL ?? 'http://localhost:8080';

const casos = [
  ['/api/v1/openapi.json', (s) => s.openapi?.startsWith('3.0') && '/troparios/{id}.json' in s.paths],
  [
    '/api/v1/indice.json',
    (i) =>
      i.colecoes.some((c) => c.nome === 'troparios' && c.total === 41) &&
      i.colecoes.some((c) => c.nome === 'kondakios' && c.total === 41) &&
      i.colecoes.some((c) => c.nome === 'dogmaticos' && c.total === 8) &&
      i.octoecos.tons.length === 8 &&
      Object.keys(i.fontes).length === 2 &&
      i.octoecos.url === '/api/v1/octoecos/{tom}.json',
  ],
  ['/api/v1/troparios.json', (l) => Array.isArray(l) && l.length === 41],
  [
    '/api/v1/troparios/rei_dos_ceus.json',
    (t) => t.id === 'rei_dos_ceus' && t.tom === 6,
  ],
  [
    '/api/v1/troparios/ressurrecional_t6.json',
    (t) => t.id === 'ressurrecional_t6' && t.fonte === 1 && t.tom === 6 && t.versos.length === 2,
  ],
  [
    '/api/v1/troparios/terremoto.json',
    (t) => t.id === 'terremoto' && t.fonte === 2 && t.tom === 8,
  ],
  ['/api/v1/kondakios.json', (l) => Array.isArray(l) && l.length === 41],
  ['/api/v1/dogmaticos.json', (l) => Array.isArray(l) && l.length === 8],
  ['/api/v1/dogmaticos/ressurrecional_t6.json', (d) => d.id === 'ressurrecional_t6' && d.fonte === 1 && d.tom === 6],
  [
    '/api/v1/kondakios/ressurrecional_t6.json',
    (k) => k.id === 'ressurrecional_t6' && k.fonte === 1 && k.tom === 6 && k.versos.length >= 1,
  ],
  [
    '/api/v1/kondakios/demetrio.json',
    (k) => k.id === 'demetrio' && k.fonte === 2 && k.tom === 2,
  ],
  [
    '/api/v1/octoecos/6.json',
    (o) => o.tom === 6 && o.tropario?.id === 'ressurrecional_t6' && o.kondakio?.id === 'ressurrecional_t6' && o.dogmatica?.id === 'ressurrecional_t6',
  ],
];

let falhas = 0;
for (const [caminho, ok] of casos) {
  const res = await fetch(BASE + caminho);
  const corpo = res.ok ? await res.json() : null;
  const passou = res.status === 200 && ok(corpo);
  if (!passou) falhas++;
  console.log(`${passou ? 'OK  ' : 'FAIL'} ${res.status} ${caminho}`);
}

// /api/ e /api/v1/: páginas com a BASE.
for (const caminho of ['/api/', '/api/v1/']) {
  const r = await fetch(BASE + caminho);
  const html = await r.text();
  const ok = r.status === 200 && html.includes('Base URL') && html.includes('api/v1');
  if (!ok) falhas++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${r.status} ${caminho} (página com a BASE)`);
}

// Página inicial: guia de uso e busca.
const home = await fetch(BASE + '/');
const homeHtml = await home.text();
const homeOk = home.status === 200 && homeHtml.includes('<title>slujb-api</title>') && homeHtml.includes('id="search"');
if (!homeOk) falhas++;
console.log(`${homeOk ? 'OK  ' : 'FAIL'} ${home.status} / (página inicial)`);

const naoExiste = await fetch(BASE + '/api/v1/troparios/nao-existe.json');
const passou404 = naoExiste.status === 404;
if (!passou404) falhas++;
console.log(`${passou404 ? 'OK  ' : 'FAIL'} ${naoExiste.status} /api/v1/troparios/nao-existe.json (esperado 404)`);

if (falhas) {
  console.error(`${falhas} falha(s)`);
  process.exit(1);
}
console.log('smoke ok');
