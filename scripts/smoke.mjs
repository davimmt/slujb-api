#!/usr/bin/env node
// Smoke test: sobe o servidor do dist/ e confere URLs reais.
// Uso: BASE_URL=http://localhost:8080 node scripts/smoke.mjs
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

const BASE = process.env.BASE_URL ?? 'http://localhost:8080';

// Os totais esperados vêm dos próprios YAML de data/: adicionar um hino não quebra o smoke.
const TOTAL = Object.fromEntries(
  ['troparios', 'kondakios', 'dogmaticos'].map((nome) => [
    nome,
    Object.keys(parse(readFileSync(new URL(`../data/${nome}.yaml`, import.meta.url), 'utf8')) ?? {}).length,
  ]),
);

const casos = [
  ['/api/v1/openapi.json', (s) => s.openapi?.startsWith('3.0') && '/troparios/{id}.json' in s.paths],
  [
    '/api/v1/indice.json',
    (i) =>
      i.colecoes.some((c) => c.nome === 'troparios' && c.total === TOTAL.troparios) &&
      i.colecoes.some((c) => c.nome === 'kondakios' && c.total === TOTAL.kondakios) &&
      i.colecoes.some((c) => c.nome === 'dogmaticos' && c.total === TOTAL.dogmaticos) &&
      i.octoecos.tons.length === 8 &&
      Object.keys(i.fontes).length === 2 &&
      i.octoecos.url === '/api/v1/octoecos/{tom}.json',
  ],
  ['/api/v1/versao.json', (v) => /^[0-9a-f]{12}$/.test(v.versao)],
  [
    '/api/v1/tudo.json',
    (t) =>
      /^[0-9a-f]{12}$/.test(t.versao) &&
      t.colecoes.troparios?.length === TOTAL.troparios &&
      t.colecoes.kondakios?.length === TOTAL.kondakios &&
      t.colecoes.dogmaticos?.length === TOTAL.dogmaticos,
  ],
  ['/api/v1/troparios.json', (l) => Array.isArray(l) && l.length === TOTAL.troparios],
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
  ['/api/v1/kondakios.json', (l) => Array.isArray(l) && l.length === TOTAL.kondakios],
  ['/api/v1/dogmaticos.json', (l) => Array.isArray(l) && l.length === TOTAL.dogmaticos],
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
  [
    '/api/v1/hinos/query/mae.json',
    (b) => b.prefixo === 'mae' && b.total === b.itens.length && b.total > 0 && b.itens.every((i) => i.url.startsWith('/api/v1/')),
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

// Qualquer caminho inexistente: status 404 e corpo JSON (404.html do build).
for (const caminho of ['/api/v1/troparios/nao-existe.json', '/api/v1/hinos/query/ab.json']) {
  const r = await fetch(BASE + caminho);
  const corpo = await r.json().catch(() => null);
  const passou = r.status === 404 && corpo?.erro === 404;
  if (!passou) falhas++;
  console.log(`${passou ? 'OK  ' : 'FAIL'} ${r.status} ${caminho} (404 em JSON)`);
}

// Cliente com cache (public/slujb.js): 1º carregamento baixa tudo; os seguintes,
// dentro do intervalo, não fazem pedido; depois dele, só versao.json.
{
  const js = await fetch(BASE + '/slujb.js');
  const jsOk = js.status === 200 && (js.headers.get('content-type') ?? '').includes('javascript');
  if (!jsOk) falhas++;
  console.log(`${jsOk ? 'OK  ' : 'FAIL'} ${js.status} /slujb.js (content-type javascript)`);

  const { Slujb } = await import(new URL('../public/slujb.js', import.meta.url));
  const mapa = new Map();
  const storage = { getItem: (k) => mapa.get(k) ?? null, setItem: (k, v) => mapa.set(k, v), removeItem: (k) => mapa.delete(k) };
  const pedidos = [];
  const contar = (url, init) => (pedidos.push(new URL(url).pathname), fetch(url, init));
  const novo = (intervalo) => new Slujb({ base: BASE + '/api/v1/', storage, fetch: contar, intervalo });

  const t = await novo(60_000).tropario('ressurrecional_t6');
  const o = await novo(60_000).octoecos(6); // "reload": nova instância, mesmo storage
  const depoisCache = pedidos.length;

  // Intervalo vencido: responde do cache na hora e confere a versão em segundo plano.
  const vencido = novo(0);
  const dadosVencido = await vencido.dados();
  await vencido.revalidando;

  await novo(60_000).atualizar(); // força: só versao.json
  const casosCliente = [
    ['1º carregamento baixa tudo.json', t?.tom === 6 && pedidos[0] === '/api/v1/tudo.json'],
    ['reload dentro do intervalo não faz pedido', depoisCache === 1 && o.dogmatica?.id === 'ressurrecional_t6'],
    ['intervalo vencido responde do cache e confere só versao.json', dadosVencido.colecoes.troparios.length === TOTAL.troparios && pedidos[1] === '/api/v1/versao.json'],
    ['atualizar() pede só versao.json', pedidos.length === 3 && pedidos[2] === '/api/v1/versao.json'],
    ['item inexistente devolve null', (await novo(60_000).tropario('nao-existe')) === null],
    ['dados vêm congelados', Object.isFrozen(t) && Object.isFrozen(t.versos[0])],
  ];

  // Sem rede e com rede travada: usa o cache; o travado respeita o timeout.
  const opts = { base: BASE + '/api/v1/', storage, intervalo: 0 };
  const offline = new Slujb({ ...opts, fetch: () => Promise.reject(new Error('offline')) });
  casosCliente.push(['offline usa o cache', (await offline.atualizar()).colecoes.troparios.length === TOTAL.troparios]);
  const travado = new Slujb({ ...opts, timeout: 200, fetch: () => new Promise(() => {}) });
  const inicio = Date.now();
  const r = await travado.atualizar();
  casosCliente.push(['rede travada cai no cache após o timeout', r.colecoes.troparios.length === TOTAL.troparios && Date.now() - inicio < 2000]);

  // Concorrência: atualizar() no meio de outra carga não perde a sua promessa.
  const conc = novo(60_000);
  const p1 = conc.atualizar();
  const p2 = conc.atualizar();
  await p1;
  casosCliente.push(['atualizar() concorrente mantém o pendente', conc.pendente === p2 || conc.pendente === null]);
  await p2;

  // Versão nova: onAtualizar recebe os dados novos.
  storage.setItem(`slujb-api:${BASE}/api/v1/`, JSON.stringify({ ...JSON.parse(mapa.get(`slujb-api:${BASE}/api/v1/`)), versao: '000000000000', checadoEm: 0 }));
  let novos = null;
  const comVersaoVelha = new Slujb({ ...opts, onAtualizar: (d) => (novos = d) });
  await comVersaoVelha.dados();
  await comVersaoVelha.revalidando;
  casosCliente.push(['versão diferente baixa tudo e chama onAtualizar', novos?.versao && novos.versao !== '000000000000']);

  for (const [nome, ok] of casosCliente) {
    if (!ok) falhas++;
    console.log(`${ok ? 'OK  ' : 'FAIL'} cliente: ${nome}`);
  }
}

if (falhas) {
  console.error(`${falhas} falha(s)`);
  process.exit(1);
}
console.log('smoke ok');
