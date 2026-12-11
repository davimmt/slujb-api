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
scripts/smoke.mjs      # confere URLs reais
Dockerfile, Makefile   # build e teste em container
```

## Endpoints de leitura

Site: `https://davimmt.github.io/slujb-api/`. A página inicial (`/`) tem um guia de uso e uma busca de tropários e kondákions.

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

### Como descobrir os ids

Para ver quais ids existem antes de pedir um item:

```sh
curl http://localhost:8080/api/v1/indice.json
```

Cada entrada de `itens` traz a `url` do item completo. Por exemplo, para o tom 6 do octoecos, use `/octoecos/6.json`. Para um santo do menaion, procure o id no índice e monte `/troparios/{id}.json`.

### Formato da resposta

Um hino (tropário ou kondákion) tem a forma (exemplo abreviado, `versos` tem menos linhas que o original):

```json
{"id":"ressurrecional_t6","fonte":1,"titulo":"Ressurrecional","tom":6,"versos":[["Acima do Teu túmulo","estavam os Poderes angélicos,"],["Ó Senhor, ressuscitado dentre os mortos, glória a Ti!"]]}
```

- `fonte`: inteiro. `1` = Octoecos (ciclo por tom), `2` = Menaion (festas e santos). O mapeamento completo vem em `fontes` no `/indice.json`.
- `tom`: inteiro de 1 a 8.
- `versos`: lista de blocos. Cada bloco é um trecho separado por `//` no texto original; cada linha dentro dele é separada por `/`.

Ids que não existem devolvem 404 (página padrão do GitHub Pages).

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
