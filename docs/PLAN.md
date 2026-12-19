# MLP TCG: plan of attack

Self-hosted web app for the Kayou My Little Pony TCG: collections, deck building, and an online 1v1 simulator.
Ships as Docker images (immich-style), with versioned GitHub releases that self-hosters pull.

## Decisions (confirmed)
- **Card data**: no bundled card data or art. The app ships a card schema plus an admin importer (JSON/CSV and an art
  folder or zip). Reasons: no complete public database exists, and bundling art would be a copyright problem.
- **Stack**: TypeScript monorepo, one shared rules engine used by both server and client.
- **Order**: vertical slice first (auth, collection, decks), then the simulator, then polish and release.

## Architecture
```
apps/web        React + Vite + TS. Collection, deck builder, lobby, game table. Tailwind, Zustand.
apps/server     Fastify + WebSocket. REST for accounts/collections/decks, WS for lobbies and games.
packages/engine Pure TS rules engine: (state, action) -> state + events. No I/O. Runs on the server (authoritative)
                and in the browser (prediction, legal-move highlighting, replays).
packages/shared Card schema, API types, validation (zod).
docker/         Dockerfile (multi-stage), compose.yml (web+server in one image, postgres, volume for art).
```
- **DB**: Postgres via Drizzle (migrations run on container start). Art lives on a volume and is served as WebP
  thumbnails (sharp) with long cache headers.
- **Auth**: username + password (argon2), httpOnly session cookies. First registered user becomes admin. Invite links
  or open signup is a config flag. No external services needed.
- **Lobbies**: create a lobby, share a link/code, the friend joins, both pick decks, ready up. Spectators are later.
- **Realtime**: server-authoritative. Clients send *intents*, the server validates through the engine and broadcasts
  per-player *views* (hidden info stripped: hands, plans, decks). Reconnect restores from a state snapshot plus an
  action log.

## Rules engine (see docs/RULES-DIGEST.md)
- State: zones per player (main deck, scene deck, hand, adventure x3, story zone with 4 stages + plans, scene zone,
  rest zone), turn/phase/step, priority.
- **Chain/stack (Riftatlas feel)**: every event, activated effect, Inspire flip and trigger goes on a LIFO chain.
  After each item is added, the opponent gets a response window. Both players passing in a row resolves the top item.
  Triggers batch per rule 501.1.1 (non-turn player's first). The official PDF has no response windows outside the
  Exchange, so the window is data-driven: card/effect timing flags decide who can respond when. Defaults match the
  PDF exactly, with an optional "casual" mode.
- Effects are a small declarative DSL (JSON) compiled to engine ops, with a TS escape hatch for odd cards. A card
  without implemented text falls back to "manual" (players resolve it by hand through a text prompt), so the game is
  always playable.
- Tested by scripted scenarios per rule number (e.g. `404.5 tie => both lose`) and a fuzz test (random legal
  play never throws, state invariants hold).

## Collection and decks
- Card table: number, name, set, type, rarity, cost, inspiration, keywords, text, art. Sort/filter by type, cost,
  set, rarity, keyword, owned/missing, minimum copies. Table view and grid view (xinomorph-style), hover preview.
- Collection: per user, qty and foil qty per card number. Edit inline, bulk-add mode, CSV import/export.
- Public profile pages (`/u/<name>`) so friends can view each other's collections. Per-profile visibility setting.
- Deck builder with live validation: 50 main (max 4 per card number, foils count together), 15 scenes (Everyday
  unlimited), 4 stories (same main title, different subtitles, ascending stage), 1 main character. Shows owned vs
  missing, export/import deck lists.

## UI and feel
- Dark, modern; Tailwind plus CSS variables. Route-level code splitting, virtualized card grid, WebP thumbs, optimistic UI.
- Holo card effect (pointer-tracked tilt and foil gradient, pure CSS/JS), animated flow-field background (canvas,
  paused when the tab is hidden or reduced-motion is set). Both are opt-out in settings for weak devices.
- Game table: drag/drop plus click-to-act, animated chain panel, phase tracker, log.

## Milestones
| # | Scope | Done when |
|---|-------|-----------|
| M0 | Repo, workspaces, CI, dev compose, this plan | `npm test` and lint green in CI |
| M1 | Shared card schema, importer, art pipeline, accounts | admin imports a sample set, users sign up and log in |
| M2 | Collection viewer + editing + CSV | filter/sort/profile page works with 2k cards at 60fps |
| M3 | Deck builder + validation + saved decks | invalid decks are explained, legal ones saved |
| M4 | Engine v1: setup, turns, exchange, story, win/lose | every rule in the digest has a passing scenario test |
| M5 | Chain/priority, effect DSL, lobbies, WS play | two browsers finish a game |
| M6 | Table UI, animations, holo/flow-field, reconnect | feels snappy on mid hardware |
| M7 | Release: GHCR images, tagged GitHub releases, upgrade docs | `docker compose pull` upgrades with migrations |

## Release
- Semver tags (`v0.1.0`). A GitHub Actions workflow builds multi-arch images (amd64/arm64) to GHCR, tagged `vX.Y.Z`,
  `X.Y`, `latest`, and attaches `compose.yml` and `.env.example` to the GitHub release with generated notes.
- Self-hosters run `docker compose pull && docker compose up -d`. Migrations run automatically, with a backup note
  in the ops doc (`docs/ops.md`, written in M7).

## Open questions (need card text or user input)
1. Do any cards have timing outside the Main Phase or Exchange (e.g. "play any time")? Decides the response windows.
2. "Disrupt Plan": which cards return to hand versus the Rest Zone is printed per card. Needs card text.
3. Rules gaps listed in the digest (Plan reveal on tie, Scene Deck cut when empty, etc.).
4. Repo name, GitHub owner for GHCR, and license.
5. Will Docker be available to test the images? This dev VM has none installed.
