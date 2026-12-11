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
    '/api/v1/troparios/d6.json',
    (t) => t.id === 'd6' && t.fonte === 1 && t.tom === 6 && t.versos.length === 2,
  ],
  [
    '/api/v1/troparios/terremoto.json',
    (t) => t.id === 'terremoto' && t.fonte === 2 && t.tom === 8,
  ],
  ['/api/v1/kondakios.json', (l) => Array.isArray(l) && l.length === 41],
  [
    '/api/v1/kondakios/d6.json',
    (k) => k.id === 'd6' && k.fonte === 1 && k.tom === 6 && k.versos.length >= 1,
  ],
  [
    '/api/v1/kondakios/demetrio.json',
    (k) => k.id === 'demetrio' && k.fonte === 2 && k.tom === 2,
  ],
  [
    '/api/v1/octoecos/6.json',
    (o) => o.tom === 6 && o.tropario?.id === 'd6' && o.kondakio?.id === 'd6',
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

const naoExiste = await fetch(BASE + '/api/v1/troparios/nao-existe.json');
const passou404 = naoExiste.status === 404;
if (!passou404) falhas++;
console.log(`${passou404 ? 'OK  ' : 'FAIL'} ${naoExiste.status} /api/v1/troparios/nao-existe.json (esperado 404)`);

if (falhas) {
  console.error(`${falhas} falha(s)`);
  process.exit(1);
}
console.log('smoke ok');
