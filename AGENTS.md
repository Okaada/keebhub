# AGENTS.md

**KeebHub**: editor visual de keymaps ZMK, ponte de build (PR no repo `zmk-config` do usuário,
GitHub Actions gera o `.uf2`) e treino de digitação com coach de IA opcional (BYOK, OpenRouter).
Roda como site ([keebhub.dev](https://keebhub.dev), Cloudflare Pages) e como app local (Node).
Este arquivo é o contexto para agentes que mexem no código.

## Onde ler antes

- `docs/arquitetura.md`: núcleo puro + duas cascas (local e online), mapa dos arquivos.
- `docs/seguranca.md`: onde fica cada segredo e o que sai do navegador. Leia antes de mexer em
  `functions/`, login, proxy do GitHub ou IA.
- `docs/deploy.md`: Cloudflare Pages, GitHub App, D1, KMS.
- `PRODUCT.md` (público, tom) e `DESIGN.md` (sistema visual "kit sheet"): leia antes de mexer na UI.

## Comandos

```sh
npm start                                          # local: http://127.0.0.1:5173
npm test                                           # node --test
npm run build:web && npx wrangler pages dev dist   # site + Functions: http://localhost:8788
ZMK_KEYMAP_PATH=/tmp/x.keymap npm start            # testa numa cópia, sem tocar no keymap real
```

## Mapa

- `src/keymap/`: núcleo puro (sem IO), usado pelo Node e pelo navegador. Parser, serializer,
  validação, catálogo, diffs, sessão de edição, reorder, share.
- `src/layout/`: geometrias empacotadas e `derive.js` (layout a partir do repo do usuário).
- `src/server.js`: servidor local. `src/sync/`: git/gh e build no modo local.
- `src/ai/`: cliente OpenRouter e KMS, compartilhado pelo site e pelo modo local.
- `web/`: UI vanilla ES modules. `web/online.js` implementa as rotas `/api/*` no navegador (site).
- `functions/`: Pages Functions do site (auth GitHub, proxy `/api/gh`, `/api/ai`, cache de `/a/`).
- `scripts/build-web.mjs`: monta `dist/` com assets versionados em `/a/<hash>/`.

## Invariantes

- **Round-trip**: serializar sem edição devolve o `.keymap` byte-idêntico (há teste). O serializer
  reescreve por offset só o que mudou; nunca reformate o arquivo inteiro.
- **Contagem de teclas** por layer = `layout.keyCount`; **aridade** dos behaviors conforme
  `src/keymap/catalog.js`; tipos de behavior em `behaviorTypes.js`. Nomes de layer via
  `display-name`, sem renomear o nó.
- **Mesma API nas duas cascas**: rota nova em `/api/*` vai em `src/server.js` e em `web/online.js`.
- **Arquivo novo em `web/`** precisa entrar na lista `STATIC` de `src/server.js` e na lista de
  `scripts/build-web.mjs`. `online.js` fica fora de `STATIC` de propósito: é assim que a UI
  descobre que está no modo local.
- **Textos da UI** em português; tradução em `web/en.js`, chaveada pelo texto em português.
- **Segurança**: token do GitHub e chave da IA nunca chegam ao JS da página nem a log; POST só da
  própria origem; resposta de IA é dado não confiável (só `textContent`, nunca HTML).
- **Dados pessoais não são versionados**: `config.json`, `profiles/*.json` e `keymaps/*.keymap`
  reais são gitignored; só os `*.example.*` entram no repo.

## Como trabalhar

- **Verifique, não presuma**: `npm test`; para mudança de keymap, também
  `uvx --from keymap-drawer keymap parse -z <arquivo>`. Mudança visual ou interativa: abra no
  navegador e exercite.
- **Nunca mexa no estado real ao verificar**: use `ZMK_KEYMAP_PATH` numa cópia; teste de build
  não deixa branch/PR sobrando no repo `zmk-config`.
- **Commit, push e PR só com confirmação** do usuário.
- **Planos** de features ficam em páginas duráveis do ai-memory (`plans/<feature>.md`), com
  escopo, não-objetivos e tarefas em checkbox. `openspec/` é registro congelado até out/2026 e
  está defasado; a referência do comportamento atual é o código e os testes.
