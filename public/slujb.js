// slujb.js: cliente da slujb-api com cache local.
//
// Baixa /tudo.json uma vez, guarda no localStorage e reaproveita entre reloads.
// De tempos em tempos (padrão: 6 h) confere só /versao.json, que é minúsculo, em segundo
// plano: quem chama recebe o cache na hora. Baixa tudo de novo apenas se a versão mudou.
// Sem rede (ou com rede travada), usa o que tiver no cache.
//
// Uso no navegador (ES module):
//   import { Slujb } from "https://davimmt.github.io/slujb-api/slujb.js";
//   const api = new Slujb();
//   const t = await api.tropario("ressurrecional_t6");
//   const o = await api.octoecos(6);
//
// Os objetos devolvidos são congelados (Object.freeze), porque são o próprio cache.
// Para alterar, faça uma cópia: structuredClone(t).
//
// Opções (tipos em slujb.d.ts):
//   base         URL da API (padrão: a publicada no GitHub Pages)
//   intervalo    ms entre conferências de versão (padrão: 6 h; 0 = confere em todo carregamento)
//   timeout      ms máximos de cada pedido (padrão: 8 s)
//   storage      objeto com getItem/setItem/removeItem (padrão: localStorage; null = só memória)
//   fetch        função fetch (padrão: globalThis.fetch)
//   onAtualizar  chamada com os dados novos quando a conferência em segundo plano acha outra versão

export const BASE_PADRAO = "https://davimmt.github.io/slujb-api/api/v1/";
const SEIS_HORAS = 6 * 60 * 60 * 1000;

export class Slujb {
  constructor({ base = BASE_PADRAO, intervalo = SEIS_HORAS, timeout = 8000, storage, fetch: f, onAtualizar } = {}) {
    this.base = new URL(base).href.replace(/\/?$/, "/");
    this.intervalo = intervalo;
    this.timeout = timeout;
    this.storage = storage === undefined ? storageNavegador() : storage;
    this.fetch = f ?? ((...a) => globalThis.fetch(...a));
    this.onAtualizar = onAtualizar;
    this.chave = `slujb-api:${this.base}`;
    this.memoria = null; // { versao, checadoEm, dados }
    this.indices = null; // { versao, porColecao: { troparios: Map(id -> item) } }
    this.pendente = null; // carga em andamento; evita pedidos duplicados
    this.revalidando = null; // conferência em segundo plano, se houver
  }

  // Todas as coleções: { versao, fontes, colecoes: { troparios: [...], ... } }.
  dados() {
    return this.pendente ?? this.#unico(this.#carregar(false));
  }

  // Ignora o intervalo e confere a versão agora (esperando a resposta, até o timeout).
  atualizar() {
    return this.#unico(this.#carregar(true));
  }

  // Apaga o cache local.
  limpar() {
    this.memoria = null;
    this.indices = null;
    try { this.storage?.removeItem(this.chave); } catch {}
  }

  async lista(colecao) {
    return (await this.dados()).colecoes[colecao] ?? [];
  }

  async item(colecao, id) {
    const dados = await this.dados();
    if (this.indices?.versao !== dados.versao) {
      const porColecao = {};
      for (const [nome, itens] of Object.entries(dados.colecoes)) {
        porColecao[nome] = new Map(itens.map((x) => [x.id, x]));
      }
      this.indices = { versao: dados.versao, porColecao };
    }
    return this.indices.porColecao[colecao]?.get(id) ?? null;
  }

  tropario(id) { return this.item("troparios", id); }
  kondakio(id) { return this.item("kondakios", id); }
  dogmatico(id) { return this.item("dogmaticos", id); }

  // Igual a /octoecos/{tom}.json: { tom, tropario?, kondakio?, dogmatica? }.
  async octoecos(tom) {
    const id = `ressurrecional_t${tom}`;
    const [tropario, kondakio, dogmatica] = await Promise.all([
      this.tropario(id), this.kondakio(id), this.dogmatico(id),
    ]);
    const o = { tom: Number(tom) };
    if (tropario) o.tropario = tropario;
    if (kondakio) o.kondakio = kondakio;
    if (dogmatica) o.dogmatica = dogmatica;
    return o;
  }

  // Guarda a promessa como "pendente" e só a limpa se ainda for a mesma
  // (uma chamada a atualizar() no meio não perde a sua).
  #unico(p) {
    this.pendente = p;
    p.finally(() => { if (this.pendente === p) this.pendente = null; }).catch(() => {});
    return p;
  }

  async #carregar(forcar) {
    const cache = this.memoria ?? this.#ler();
    if (!cache) return this.#baixarTudo(null); // primeira vez: não há o que mostrar sem rede

    this.memoria = cache;
    if (forcar) return this.#revalidar(cache);
    const vencido = Date.now() - cache.checadoEm >= this.intervalo;
    if (vencido && !this.revalidando) {
      // Responde já com o cache e confere em segundo plano.
      this.revalidando = this.#revalidar(cache)
        .then((dados) => { if (dados !== cache.dados) this.onAtualizar?.(dados); })
        .catch(() => {})
        .finally(() => (this.revalidando = null));
    }
    return cache.dados;
  }

  // Confere a versão; devolve os dados novos se mudou, ou os do cache (também em caso de erro).
  async #revalidar(cache) {
    try {
      // no-cache: o navegador revalida com ETag em vez de usar a cópia de 10 min do Pages.
      const { versao } = await this.#json("versao.json", { cache: "no-cache" });
      if (versao === cache.versao) {
        this.#salvar({ ...cache, checadoEm: Date.now() });
        return cache.dados;
      }
      return await this.#baixarTudo(versao);
    } catch {
      return cache.dados; // offline, rede travada ou API fora: segue com o que tem
    }
  }

  async #baixarTudo(versao) {
    // ?v= faz a URL mudar a cada versão, então nenhum cache intermediário devolve a antiga.
    const dados = congelar(await this.#json(versao ? `tudo.json?v=${versao}` : "tudo.json"));
    this.#salvar({ versao: dados.versao, checadoEm: Date.now(), dados });
    return dados;
  }

  async #json(caminho, init = {}) {
    const ctrl = new AbortController();
    let timer;
    const estouro = new Promise((_, rejeitar) => {
      timer = setTimeout(() => {
        ctrl.abort();
        rejeitar(new Error(`slujb-api: timeout em ${caminho}`));
      }, this.timeout);
    });
    try {
      // race: também vale para um fetch que ignore o signal.
      return await Promise.race([
        estouro,
        (async () => {
          const r = await this.fetch(this.base + caminho, { ...init, signal: ctrl.signal });
          if (!r.ok) throw new Error(`slujb-api: ${r.status} em ${caminho}`);
          return r.json();
        })(),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  #ler() {
    try {
      const s = this.storage?.getItem(this.chave);
      const c = s && JSON.parse(s);
      if (!(c?.versao && c?.dados?.colecoes && typeof c.checadoEm === "number")) return null;
      return { ...c, dados: congelar(c.dados) };
    } catch {
      return null;
    }
  }

  #salvar(c) {
    this.memoria = c;
    try { this.storage?.setItem(this.chave, JSON.stringify(c)); } catch {} // cheio ou bloqueado: fica só em memória
  }
}

function congelar(obj) {
  if (obj && typeof obj === "object" && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const v of Object.values(obj)) congelar(v);
  }
  return obj;
}

function storageNavegador() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // alguns navegadores lançam erro com cookies bloqueados
  }
}

export default Slujb;
