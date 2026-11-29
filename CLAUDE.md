# LA Automóveis — Admin Panel

React (Vite) SPA served at **`app.laautomoveis.com.br/`** (raiz, desde 28/10/2026). `admin.laautomoveis.com.br` (qualquer caminho) mostra `public/mudou.html` ("o painel mudou", vai direto sozinho a partir de 12/11) e `/admin/sw.js` serve `sw-antigo.js`, que desliga o service worker e os avisos do endereço antigo. Os dois hosts chegam no mesmo container; o nginx separa por `server_name`.

**Fonte de verdade (2026-07-24):** GitHub `kaoosurf-a11y/laautomoveis-admin` branch **`main`**.

**Caminho oficial de build na VPS:** `/etc/easypanel/projects/laautomoveis/laautomoveis-admin/code` (EasyPanel). Edite e commit aqui (ou no GitHub), não em `/opt/la-admin`.

**Deprecated:** `/opt/la-admin` — clone legado; não usar como origem de edição. Docs antigos que apontavam esse path como “real deploy source” estão obsoletos.

**Produção agora:** há features não commitadas em `Dashboard.jsx` / `api.js` (MANTER no disco até etapa dedicada). `ChatwootLink.jsx` entra no Git nesta consolidação.

Deploy continua manual via EasyPanel/imagem já usada pelo serviço — não rode `docker build` / `docker service update` sem pedido explícito do operador.

**After every deploy, verify the actual served bundle, not just "converged"** — fetch the live `index.html`, grab its `assets/index-*.js` filename, `curl` that file, and `grep` for a string unique to your change. This project got burned once by an Easypanel placeholder-deploy silently overwriting a different app's source+image (see backend `CLAUDE.md` §3) — cheap insurance against the same class of surprise here.

For the shared backend architecture (tables, loja_id conventions, n8n, Evolution) see **`laautomoveis-backend/code/CLAUDE.md`** — not duplicated here.

## Role/loja visibility model

Three roles: `admin_master` (network-wide, e.g. Felipe/Diana), `gerente` (read-only network-wide-*looking* but actually should be loja-scoped — see below), `vendedor` (own loja, own leads only).

- `src/auth.js` (frontend): `isOwner()` = `admin_master` only. `isManager()` = `admin_master` OR `gerente`.
- Nav items in `Layout.jsx` and routes in `App.jsx` use these two, plus a stricter `AdminMasterOnly` route guard (blocks gerente too, unlike the looser `OwnerOnly` which only blocks vendedor) for pages explicitly restricted to Felipe (`Clientes`, `Contatos perdidos` — confirmed 2026-07-20/21, not a bug).
- **Route guards and nav-item visibility are two separate things that must both be checked** — a real bug existed where `OwnerOnly` (route-level) only blocked `vendedor`, letting `gerente` reach admin_master-only pages by direct URL even though the nav never showed a link to them.
- `GET /api/admin/users` (backing `Equipe.jsx` and the Disparador vendor-column list) is loja-scoped for `gerente` server-side (fixed 2026-07-20 — used to return the entire cross-loja roster to any gerente).
- `GET /api/veiculos/admin/todos` is **deliberately unfiltered** by loja — confirmed decision, the inventory view is meant to be shared/unified across both stores' staff.

## Two parallel API client modules — know which one a page uses

- `src/lib/api.js` — the real client, no mock fallback, consistently `/api/...` prefixed. Used by `Veiculos.jsx`.
- `src/api.js` — older scaffold. Used by `Dashboard.jsx`, `CRM.jsx`, `Agenda.jsx`, `FollowUps.jsx`, `Layout.jsx`. Originally had a silent mock-data fallback on fetch errors (removed for the 4 main pages 2026-07-03, `Layout.jsx`'s background agenda poll deliberately still fails silently since it's just a badge/notification, not a primary data screen).
- A full migration to `lib/api.js` for the remaining pages is a known, deliberately deferred cleanup — not urgent, don't do it unprompted.

## Page-specific notes worth knowing before touching them

- **`Veiculos.jsx`**: single "Publicado no site" checkbox drives `publicar_site1`+`publicar_site2` together (per-site curation UI was built, then explicitly reverted same-day — see backend doc §2). Up/down arrows call `PATCH /:id/mover`, resolving `site` from the logged-in user's own `loja_id` (`getUser()?.loja_id === 2 ? "2" : "1"`) — admin_master defaults to site 1's order column since there's no site-switcher UI. `getUser()?.loja_id` requires the backend's `/login` and `/me` responses to include `loja_id` (added 2026-07-21 — if it's ever missing from those responses again, every loja-aware default in this page silently breaks).
- **CRM Kanban**: manual "Novo Lead" creation resolves `loja_id` server-side the same anti-spoofing way as everything else (see backend doc §2) — don't add a loja selector to this form for non-admin_master users.
- **Disparador**: NOT the same thing as the WhatsApp AI pipeline — it's the reactivation-campaign board (`campanha_reativacao_clientes` table), currently loja-1-only, uses vendors' *personal* WhatsApp numbers via the shared (non-isolated) Evolution service. Vendor columns are fetched dynamically from `/api/admin/users`, not hardcoded — was a real bug (hardcoded to loja-1's 3 vendor names) until 2026-07-20.
- **Password change** (`Layout.jsx`'s "Meu perfil" modal, `POST /api/admin/trocar-senha`): works for any role on their own account — see backend doc §3/§4 for where that endpoint actually lives and its one known code-duplication wart.

## Testing constraint (important, don't try to work around it)

Claude cannot log into this admin panel — typing any password (even the shared default) into the login form, or minting a bypass JWT with the known secret, are both hard-blocked regardless of task authorization. For role-scoped verification (`gerente` vs `vendedor` vs `admin_master` behavior), either: (a) trace it via code + direct DB checks, which is usually sufficient since most bugs here are unconditional (same for every role) rather than role-dependent, or (b) ask the actual user to log in and drive the UI while Claude verifies the resulting DB state.

## Leveza no celular (2026-10-18)

- **Ícones**: não vêm mais do CDN. `src/assets/icones/` tem a fonte Tabler recortada só nos ícones usados (25 KB em vez de ~916 KB). **Usou um ícone `ti-*` novo? Rode `python3 scripts/icones.py`** (precisa de `fonttools`) e commite os 2 arquivos gerados; senão o ícone novo aparece em branco.
- **Telas sob demanda**: `App.jsx` carrega cada página com `React.lazy` e baixa as outras em segundo plano 2,5 s depois. Página nova entra na lista com `tela(() => import(...))` e em `TELAS`.
- **Fotos dos cards** (CRM e Follow-ups) usam `src/lib/useVisivel.js`; fotos de Veículos/Status com `loading="lazy"`. `.kanban-card` tem `content-visibility:auto` (card fora da tela não é desenhado).
- Medição antes/depois (4G lento, CPU 4x, 390x844 e 820x1180): `/root/reports/painel-leveza-celular-20261018.md`.

## Instantâneo e app (2026-10-28)

- **`src/memoria.js`**: CRM (`kanban:`), Follow-up e Veículos guardam a última resposta na memória da aba. Ao voltar pra tela, mostra na hora e atualiza por baixo. Só memória (nada de lead no `localStorage`); chave por usuário, limpa no `logout()`. `App.jsx` pré-busca os três 2,5 s depois de abrir.
- **Fotos de Veículos** saem por `?w=` (redimensionador do backend, `imageResize.js`, cache de 1 ano): capa de ~400 KB vira ~60 KB.
- **App instalável**: `public/manifest.json` + ícones em `public/` (sem service worker, de propósito: nada de versão velha presa no aparelho).

## Avisos do app e primeira vez (2026-10-28)

- `public/sw.js` só cuida de push e do toque no aviso (sem `fetch`, sem cache). Aviso com link antigo `/admin/...` é convertido pra raiz.
- `src/lib/avisos.js` + `components/Avisos.jsx` (menu e faixa) + `components/PrimeiraVez.jsx` (baixar app, ativar avisos, ajustar aparelho; marca `la_primeira_vez_v1`). Backend: `src/lib/push.js` e `/api/push/*`.
- Sair do painel desliga o aparelho daquele usuário (`/api/push/sair`).

## Entrar com Face ID ou digital (2026-11-29)

- `src/lib/passkey.js` + `components/PasskeyPerfil.jsx` (Meu perfil) + botão no `Login.jsx`, só quando o aparelho suporta. Some em "Ver como". Teste: autenticador virtual do Chrome contra backend local (`PASSKEY_ORIGEM=http://localhost:5199`).
