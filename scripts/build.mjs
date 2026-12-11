#!/usr/bin/env node
// Gera a API estática em dist/api/v1 a partir de data/*.yaml.
// Falha (exit 1) se o openapi.yaml (fonte, em YAML) for inválido, se algum item não respeitar
// o schema, ou se o spec documentar uma URL que não foi gerada.
import { readFile, writeFile, mkdir, rm, cp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { parse } from 'yaml';
import Ajv from 'ajv';
import SwaggerParser from '@apidevtools/swagger-parser';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA = path.join(ROOT, 'data');
const DIST = path.join(ROOT, 'dist');
const API = path.join(DIST, 'api', 'v1');

// Coleções: data/<nome>.yaml -> /api/v1/<nome>.json e /api/v1/<nome>/<id>.json
// Adicione uma linha aqui e os paths correspondentes no openapi.yaml.
const COLECOES = [
  { nome: 'troparios', schema: 'Tropario' },
  { nome: 'kondakios', schema: 'Kondakio' },
  { nome: 'dogmaticos', schema: 'Hino' },
];

const json = (obj) => JSON.stringify(obj);

// Mapeamento do campo `fonte` (inteiro nos dados -> nome do livro).
const FONTES = { 1: 'octoecos', 2: 'menaion' };

async function main() {
  const specText = await readFile(path.join(ROOT, 'openapi.yaml'), 'utf8');
  const spec = parse(specText);

  // 1) O próprio spec precisa ser OpenAPI 3.0 válido, com refs resolvidas.
  await SwaggerParser.validate(structuredClone(spec));

  // 2) Dados são validados contra os componentes do spec.
  const ajv = new Ajv({ allErrors: true, strict: false });
  const validar = (schema) =>
    ajv.compile({ $ref: `#/components/schemas/${schema}`, components: spec.components });

  await rm(DIST, { recursive: true, force: true });
  await mkdir(API, { recursive: true });

  const checarIndice = validar('Indice');
  const indice = {
    fontes: FONTES,
    colecoes: [],
    octoecos: { url: '/api/v1/octoecos/{tom}.json', tons: [] },
  };

  const porColecao = {};
  for (const { nome, schema } of COLECOES) {
    const arquivo = path.join(DATA, `${nome}.yaml`);
    if (!existsSync(arquivo)) throw new Error(`falta ${path.relative(ROOT, arquivo)}`);

    const dados = parse(await readFile(arquivo, 'utf8')) ?? {};
    const check = validar(schema);
    const lista = [];
    porColecao[nome] = {};

    await mkdir(path.join(API, nome), { recursive: true });
    for (const [id, corpo] of Object.entries(dados)) {
      const item = { id, ...corpo };
      if (!check(item)) {
        throw new Error(`${nome}/${id}: ${ajv.errorsText(check.errors)}`);
      }
      porColecao[nome][id] = item;
      lista.push(item);
      await writeFile(path.join(API, nome, `${id}.json`), json(item));
    }
    await writeFile(path.join(API, `${nome}.json`), json(lista));
    indice.colecoes.push({
      nome,
      url: `/api/v1/${nome}.json`,
      total: lista.length,
      itens: lista.map(({ id, titulo, tom, fonte }) => ({
        id,
        url: `/api/v1/${nome}/${id}.json`,
        titulo,
        tom,
        fonte,
      })),
    });
    console.log(`${nome}: ${lista.length} itens`);
  }

  // 3) Octoecos: por tom, junta as partes de id ressurrecional_tN das coleções disponíveis.
  const checarOctoecos = validar('Octoecos');
  const tons = [];
  for (let tom = 1; tom <= 8; tom++) {
    const id = `ressurrecional_t${tom}`;
    const oct = { tom };
    if (porColecao.troparios?.[id]) oct.tropario = porColecao.troparios[id];
    if (porColecao.kondakios?.[id]) oct.kondakio = porColecao.kondakios[id];
    if (porColecao.dogmaticos?.[id]) oct.dogmatica = porColecao.dogmaticos[id];
    if (Object.keys(oct).length === 1) continue;

    if (!checarOctoecos(oct)) {
      throw new Error(`octoecos/${tom}: ${ajv.errorsText(checarOctoecos.errors)}`);
    }
    await mkdir(path.join(API, 'octoecos'), { recursive: true });
    await writeFile(path.join(API, 'octoecos', `${tom}.json`), json(oct));
    tons.push(tom);
  }
  indice.octoecos.tons = tons;
  console.log(`octoecos: tons ${tons.join(', ') || '(nenhum)'}`);

  if (!checarIndice(indice)) {
    throw new Error(`indice: ${ajv.errorsText(checarIndice.errors)}`);
  }
  await writeFile(path.join(API, 'indice.json'), json(indice));

  // 4) Versão + tudo num arquivo, para clientes com cache (ver public/slujb.js).
  //    A versão é um hash do conteúdo: não muda se os textos não mudarem.
  const colecoes = Object.fromEntries(
    Object.entries(porColecao).map(([nome, itens]) => [nome, Object.values(itens)]),
  );
  const versao = createHash('sha256').update(json({ fontes: FONTES, colecoes })).digest('hex').slice(0, 12);
  const tudo = { versao, fontes: FONTES, colecoes };
  const checarTudo = validar('Tudo');
  if (!checarTudo(tudo)) throw new Error(`tudo: ${ajv.errorsText(checarTudo.errors)}`);
  await writeFile(path.join(API, 'tudo.json'), json(tudo));
  await writeFile(path.join(API, 'versao.json'), json({ versao }));
  console.log(`versao: ${versao}`);

  // 4b) Busca por prefixo: um arquivo por prefixo de palavra (3+ letras, sem acento, minúsculo).
  //     Cada arquivo lista os hinos com alguma palavra que começa com o prefixo.
  //     Um prefixo que não foi gerado (ou frase com mais de uma palavra) devolve 404.
  const MIN_PREFIXO = 3;
  const semAcento = (s) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  const resumos = [];
  const hinosPorPrefixo = new Map();
  for (const { nome } of COLECOES) {
    for (const item of Object.values(porColecao[nome])) {
      const i = resumos.length;
      resumos.push({ id: item.id, url: `/api/v1/${nome}/${item.id}.json`, titulo: item.titulo, tom: item.tom, fonte: item.fonte });
      const palavras = new Set(semAcento([item.titulo, ...item.versos.flat()].join(' ')).match(/[a-z0-9]+/g) ?? []);
      for (const palavra of palavras) {
        for (let n = MIN_PREFIXO; n <= palavra.length; n++) {
          const prefixo = palavra.slice(0, n);
          if (!hinosPorPrefixo.has(prefixo)) hinosPorPrefixo.set(prefixo, new Set());
          hinosPorPrefixo.get(prefixo).add(i);
        }
      }
    }
  }
  await mkdir(path.join(API, 'hinos', 'query'), { recursive: true });
  const checarBusca = validar('Busca');
  for (const [prefixo, indices] of hinosPorPrefixo) {
    const busca = { prefixo, total: indices.size, itens: [...indices].map((i) => resumos[i]) };
    if (!checarBusca(busca)) throw new Error(`busca/${prefixo}: ${ajv.errorsText(checarBusca.errors)}`);
    await writeFile(path.join(API, 'hinos', 'query', `${prefixo}.json`), json(busca));
  }
  console.log(`busca: ${hinosPorPrefixo.size} prefixos`);

  // 5) O spec é publicado junto com a API.
  await writeFile(path.join(API, 'openapi.json'), json(spec));
  await writeFile(path.join(DIST, '.nojekyll'), '');
  // Página inicial (guia de uso e busca) vem de public/.
  await cp(path.join(ROOT, 'public'), DIST, { recursive: true });
  // Pages serve este arquivo para qualquer caminho inexistente (status 404): o corpo é JSON.
  await writeFile(path.join(DIST, '404.html'), json({ erro: 404, mensagem: 'Não encontrado' }));

  // 6) Confere o spec contra o que foi gerado.
  for (const { nome } of COLECOES) {
    for (const p of [`/${nome}.json`, `/${nome}/{id}.json`]) {
      if (!spec.paths[p]) throw new Error(`coleção ${nome} sem path ${p} no openapi.yaml`);
    }
  }
  if (tons.length && !spec.paths['/octoecos/{tom}.json']) {
    throw new Error('octoecos gerado sem path /octoecos/{tom}.json no openapi.yaml');
  }
  for (const p of Object.keys(spec.paths)) {
    if (p.includes('{')) continue;
    if (!existsSync(path.join(API, p))) {
      throw new Error(`openapi.yaml documenta ${p}, mas o arquivo não foi gerado`);
    }
  }

  // Páginas /api/ e /api/v1/: mostram a BASE e os endereços.
  for (const dir of [path.join(DIST, 'api'), API]) {
    await cp(path.join(ROOT, 'templates', 'api.html'), path.join(dir, 'index.html'));
  }

  console.log(`ok: ${path.relative(ROOT, API)}`);
}

main().catch((err) => {
  console.error(`build falhou: ${err.message}`);
  process.exit(1);
});
