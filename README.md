# slujb-api

API estática (OpenAPI 3.0) com as partes móveis de dois livros litúrgicos ortodoxos: o **Octoecos** (ciclo de oito tons) e o **Menaion** (festas e santos do ano). Serve para qualquer serviço que use esses textos (Divina Liturgia, Vésperas, Vigílias, Completas etc.). A API traz só os textos móveis, não a ordem do serviço.

Hoje: tropários e kondákions. Depois: estiquerios, prokimenos, megalinários.

Não há servidor de aplicação. Os dados ficam em YAML, um script gera arquivos JSON, e o GitHub Pages publica esses arquivos. Só leitura.

## Estrutura

```
openapi.yaml           # spec da API (fonte da forma dos dados)
data/troparios.yaml    # uma coleção por arquivo; chave = id
data/kondakios.yaml
scripts/build.mjs      # valida spec e dados, gera dist/
scripts/serve.mjs      # servidor estático para teste local
scripts/smoke.mjs      # confere URLs reais e o cliente com cache
public/slujb.js        # cliente JS com cache (localStorage + versão)
public/slujb.d.ts      # tipos do cliente
Dockerfile, Makefile   # build e teste em container
```

## Endpoints de leitura

Site: `https://davimmt.github.io/slujb-api/`. A página inicial (`/`) tem a busca de hinos (clique em um para abrir em tela cheia) e um link para `/api/`, que traz o guia de uso, a base URL e os exemplos de código.

Todos os endereços da API começam com `/api/v1/`, por exemplo `/api/v1/troparios/ressurrecional_t6.json`.

### Índice: o que pode ser pedido

| URL | Conteúdo |
| --- | --- |
| `/indice.json` | ponto de partida: mapeamento de `fonte`, cada coleção com total e um resumo de cada item (id, url, título, tom, fonte), além dos tons do octoecos |
| `/openapi.json` | especificação completa (OpenAPI 3.0, JSON) |

### Coleções completas

| URL | Conteúdo |
| --- | --- |
| `/troparios.json` | todos os tropários, com o texto |
| `/kondakios.json` | todos os kondákions, com o texto |
| `/dogmaticos.json` | todos os dogmáticos, com o texto |

### Cache no cliente (sem chamar a cada reload)

| URL | Conteúdo |
| --- | --- |
| `/versao.json` | `{"versao":"<hash>"}`: hash de 12 caracteres do conteúdo, só muda quando algum texto muda |
| `/tudo.json` | todas as coleções num arquivo, com a mesma `versao` |

O jeito mais simples é usar o cliente `slujb.js`, publicado na raiz do site. Ele baixa `tudo.json` uma vez, guarda no `localStorage` e, nos reloads seguintes, responde do cache sem nenhum pedido. Depois de 6 h (configurável) ainda responde do cache na hora, mas confere `versao.json` em segundo plano e baixa tudo de novo apenas se a versão mudou. Sem rede, ou com a rede travada (timeout de 8 s), usa o cache. Os objetos devolvidos são congelados; para alterar, use `structuredClone`. Tipos para TypeScript em `slujb.d.ts` (copie para o projeto junto com o `.js`, se for vendorizar).

```html
<script type="module">
  import { Slujb } from "https://davimmt.github.io/slujb-api/slujb.js";
  const api = new Slujb({
    // todas opcionais: base, intervalo (ms), timeout (ms), storage, fetch
    onAtualizar: (dados) => console.log("textos novos:", dados.versao),
  });

  const t = await api.tropario("ressurrecional_t6");
  const k = await api.kondakio("demetrio");
  const o = await api.octoecos(6);          // { tom, tropario, kondakio, dogmatica }
  const todos = await api.lista("troparios");
  await api.atualizar();                     // força conferir a versão agora
</script>
```

Para usar sem o cliente, a lógica é: guarde `tudo.json` e a `versao`; de tempos em tempos peça `versao.json` e, se mudou, peça `tudo.json?v={versao}` (o `?v=` evita o cache de 10 min do GitHub Pages logo depois de um deploy).

Em app estático (ex.: Astro), dá para baixar `tudo.json` no build e não fazer nenhum pedido em runtime; o app só precisa de rebuild quando a `versao` mudar.

### Um item

| URL | Conteúdo |
| --- | --- |
| `/troparios/{id}.json` | um tropário, ex.: `ressurrecional_t6.json`, `terremoto.json` |
| `/kondakios/{id}.json` | um kondákion, ex.: `ressurrecional_t6.json`, `demetrio.json` |
| `/dogmaticos/{id}.json` | um dogmático, ex.: `ressurrecional_t6.json` |

### Por tom (octoecos)

| URL | Conteúdo |
| --- | --- |
| `/octoecos/{tom}.json` | partes móveis do tom, de 1 a 8: tropário, kondákion e dogmática `ressurrecional_tN` (campos `tropario`, `kondakio`, `dogmatica`) |

### Busca por prefixo

| URL | Conteúdo |
| --- | --- |
| `/hinos/query/{prefixo}.json` | hinos com alguma palavra que começa com o prefixo, sem acento e em minúsculas (ex.: `mae`, `ressurr`). Mínimo de 3 letras |

É um arquivo estático gerado no build para cada prefixo, então só existem os prefixos gerados: os demais devolvem 404, e frases com mais de uma palavra não estão cobertas. A lista de prefixos vem de todos os títulos e versos.

### Como descobrir os ids

Para ver quais ids existem antes de pedir um item:

```sh
curl http://localhost:8080/api/v1/indice.json
```

Cada entrada de `itens` traz a `url` do item completo. Por exemplo, para o tom 6 do octoecos, use `/octoecos/6.json`. Para um santo do menaion, procure o id no índice e monte `/troparios/{id}.json`.

### Formato da resposta

Um hino (tropário ou kondákion) tem a forma (exemplo abreviado, `versos` tem menos linhas que o original):

```json
{"id":"ressurrecional_t6","fonte":1,"titulo":"Ressurrecional","tom":6,"versos":"Acima do Teu túmulo / estavam os Poderes angélicos, // Ó Senhor, ressuscitado dentre os mortos, glória a Ti!"}
```

- `fonte`: inteiro. `1` = Octoecos (ciclo por tom), `2` = Menaion (festas e santos). O mapeamento completo vem em `fontes` no `/indice.json`.
- `tom`: inteiro de 1 a 8.
- `versos`: uma string. Os blocos são separados por ` // ` (o `//` do texto original) e as linhas dentro de cada bloco por ` / `. Para exibir, basta dividir nesses separadores.

Ids que não existem devolvem 404 com corpo JSON `{"erro": 404, "mensagem": "Não encontrado"}` (o build gera o `404.html` do Pages com esse JSON).

## Comandos

Só com Docker:

```sh
make test     # constrói a imagem, roda o smoke test e para o container
make run      # sobe em http://localhost:8080
make stop     # para o container
make build    # só gera a imagem (valida spec e dados)
```

Com o container no ar, por exemplo:

```sh
curl http://localhost:8080/api/v1/indice.json
curl http://localhost:8080/api/v1/troparios/ressurrecional_t6.json
curl http://localhost:8080/api/v1/kondakios/ressurrecional_t6.json
curl http://localhost:8080/api/v1/octoecos/6.json
```

Se mudar `data/` ou `openapi.yaml`, rode `make build` antes de `make run`.

## Adicionar uma coleção

1. Crie `data/<nome>.yaml`.
2. Adicione a coleção em `COLECOES` em `scripts/build.mjs`.
3. Documente os paths `/<nome>.json` e `/<nome>/{id}.json` em `openapi.yaml`.

O build falha se o spec documentar uma URL que não foi gerada, ou se um item não respeitar o schema.
