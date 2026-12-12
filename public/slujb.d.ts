// Tipos de slujb.js. Forma dos dados igual aos schemas do openapi.yaml.

export interface Hino {
  readonly id: string;
  /** 1 = Octoecos, 2 = Menaion. */
  readonly fonte: 1 | 2;
  readonly titulo: string;
  /** 1 a 8. */
  readonly tom: number;
  /** Blocos (separados por // no original), cada um com linhas (separadas por /). */
  /** Blocos separados por " // "; linhas dentro do bloco, por " / ". */
  readonly versos: string;
}

export interface Tudo {
  /** Hash do conteúdo; muda só quando algum texto muda. */
  readonly versao: string;
  readonly fontes: Readonly<Record<string, "octoecos" | "menaion">>;
  readonly colecoes: Readonly<Record<string, readonly Hino[]>>;
}

export interface Octoecos {
  tom: number;
  tropario?: Hino;
  kondakio?: Hino;
  dogmatica?: Hino;
}

export interface StorageLike {
  getItem(chave: string): string | null;
  setItem(chave: string, valor: string): void;
  removeItem(chave: string): void;
}

export interface OpcoesSlujb {
  /** URL da API. Padrão: BASE_PADRAO (GitHub Pages). */
  base?: string;
  /** ms entre conferências de versão. Padrão: 6 h. 0 = confere em todo carregamento. */
  intervalo?: number;
  /** ms máximos de cada pedido. Padrão: 8000. */
  timeout?: number;
  /** Padrão: localStorage. null = só memória. */
  storage?: StorageLike | null;
  fetch?: typeof fetch;
  /** Chamada quando a conferência em segundo plano encontra uma versão nova. */
  onAtualizar?: (dados: Tudo) => void;
}

export type Colecao = "troparios" | "kondakios" | "dogmaticos" | (string & {});

export declare const BASE_PADRAO: string;

export declare class Slujb {
  constructor(opcoes?: OpcoesSlujb);
  readonly base: string;
  dados(): Promise<Tudo>;
  atualizar(): Promise<Tudo>;
  limpar(): void;
  lista(colecao: Colecao): Promise<readonly Hino[]>;
  item(colecao: Colecao, id: string): Promise<Hino | null>;
  tropario(id: string): Promise<Hino | null>;
  kondakio(id: string): Promise<Hino | null>;
  dogmatico(id: string): Promise<Hino | null>;
  octoecos(tom: number): Promise<Octoecos>;
}

export default Slujb;
