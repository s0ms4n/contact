# Contact: plan of attack

Self-hosted web app for the Kayou My Little Pony TCG: collections, deck building, and an online 1v1 simulator.
Ships as Docker images (immich-style), with versioned GitHub releases that self-hosters pull.
Named after the game's Contact phase.

## Decisions (confirmed)

- **Name**: Contact.
- **Card data and art**: not bundled. See "Card data and art".
- **Stack**: TypeScript monorepo, one rules engine shared by server and browser. Free, permissively licensed
  dependencies only (MIT/Apache/BSD/ISC; each is checked before adding, and the full list is in `THIRD-PARTY.md`).
- **License**: Apache-2.0 with a `NOTICE` file. Forks and commercial or community use are allowed; the license requires
  keeping the copyright notice and NOTICE (credit to the original repo) and stating changes.
- **Order**: vertical slice first (auth, collection, decks), then the simulator, then polish and release.
- **Rules**: the English Comprehensive Regulation v1.0.0 (via the Tier 4 guide), not the translated PDF. See
  `docs/RULES-DIGEST.md`.
- **No spell chains**: the English rules say "There are no instants or interrupts." The only non-turn-player action is
  alternating Ins Boosts during Contact. We build a visible _resolution queue_ for triggers instead of a response stack.

## Architecture

```
apps/web        React + Vite + TS. Collection, deck builder, lobby, game table. Tailwind, Zustand.
apps/server     Fastify + WebSocket. REST for accounts/collections/decks, WS for lobbies and games.
packages/engine Pure TS rules engine: (state, action) -> state + events. No I/O. Runs on the server (authoritative)
                and in the browser (legal-move highlighting, prediction, replays).
packages/shared Card schema, API types, validation (zod).
docker/         Dockerfile (multi-stage), compose.yml, .env.example.
```

- **DB**: Postgres (postgres.js) via Drizzle, migrations on start. Tests and quick local dev use PGlite (embedded Postgres,
  same SQL), so no database server is needed to develop. `DATABASE_URL=postgres://...` selects Postgres.
- **Auth**: username + password (argon2), httpOnly session cookies. First registered user becomes admin. Open signup or
  invite-only is a config flag. No external services.
- **Lobbies**: create a lobby, share a link or code, friend joins, pick decks, ready up. Spectators later.
- **Realtime**: server-authoritative. Clients send intents, the server validates through the engine and sends each player
  a _view_ (hidden info stripped: hand, plans, decks). Reconnect restores from a snapshot plus the action log.

## Card data and art (the pitch)

Two separate problems: **data** (names, numbers, costs, text) and **art**. Neither goes in the Docker image or the repo,
so `docker pull` stays small (target under 200 MB) and we don't redistribute Hasbro/Kayou artwork.

1. **Card data lives in this repo** (`data/cards/*.json`, decided). The server upserts every file on start, so a new
   set is a data PR plus a normal release. The schema is in `packages/shared`. The data is hand-entered and
   community-maintained: the public sources I found (fan wiki, retailer lists) have names and numbers but no card text.
   Admins can also import a file of the same shape through the API.
2. **Art is fetched at runtime and cached on the volume, never baked in.**
   - Source adapters are configurable. The default is the community wiki's public MediaWiki API (it lists every image
     file and URL), the others are "local folder / zip" and a custom base URL.
   - **Lazy by default**: the first time a card is shown, the server fetches the original once, makes WebP at 3 sizes
     (240, 480, 900 px wide) with `sharp`, stores them in the `art` volume and serves them with long cache headers.
     Browsing costs nothing until a card is seen.
   - **Optional "Download all art" admin job**: resumable, rate-limited (a couple of requests a second), polite
     User-Agent, progress bar and a total-size estimate before it starts.
   - Cards without art show a styled placeholder (name, cost, type), so the app works fully offline with no art at all.
   - Caveat: the images are copyrighted by their owners. We don't host or redistribute them. Each self-hoster
     fetches them for personal use. The README says so, with an unaffiliated-fan-project disclaimer, and the
     wiki's request limits are honored. Whether the wiki permits bulk fetching needs a check before the "download all" job ships.

## Rules engine

- State: per-player zones (main deck, scene deck, hand, 3 Adventure lanes, 4 stages with Plans, Scene Area, Retirement
  Area), turn/phase/step, and a resolution queue. Setup includes mulligan and the asymmetric starting Scene.
- Effects: a small declarative JSON op set (draw, reveal, move, +/- Inspiration, adorn, search...) with a TypeScript escape
  hatch. A card without implemented text falls back to a "manual" prompt so any card is playable.
- Tests: one scenario per rule (e.g. "tie retires both", "Promote blocked by a Plan at the target stage", "Intervene
  takes the lowest Plan") plus a fuzz test (random legal play never throws and invariants hold).
- Ambiguities are named rulings in `rulings.ts` so one line flips a reading.

## Collection and decks

- Card table: number, name, set, type, rarity, cost, Inspiration, keywords, text, art. Sort/filter by type, cost, set,
  rarity, keyword, owned/missing, minimum copies. Table and grid views (xinomorph style) with a hover preview.
- Collection per user: qty and foil qty per card number, inline editing, bulk-add mode, CSV import/export.
- Public profile pages `/u/<name>` so friends can view collections, with a visibility setting.
- Deck builder with live validation (50/15/4/1, max 4 per number, Everyday scenes, matching Story title), owned vs
  missing, deck list import/export.

## UI and feel

- Dark, modern. Tailwind plus CSS variables. Route code-splitting, virtualized card grid, WebP thumbs, optimistic UI.
- Holo card effect (pointer-tracked tilt and foil gradient) and an animated flow-field background (canvas, paused when
  hidden or `prefers-reduced-motion`). Both can be turned off in settings.
- Game table: three lanes facing each other, Contact panel with live totals, phase tracker, trigger queue, log.

## Milestones

| #   | Scope                                                         | Done when                                            |
| --- | ------------------------------------------------------------- | ---------------------------------------------------- |
| M0  | Repo, license, workspaces, lint/test, CI, this plan           | `npm test` and lint green                            |
| M1  | Card schema, importer, art pipeline, accounts                 | admin imports a sample set, users sign up and log in |
| M2  | Collection viewer + editing + CSV                             | filter/sort/profile pages smooth with 2k cards       |
| M3  | Deck builder + validation + saved decks                       | invalid decks are explained, legal ones saved        |
| M4  | Engine v1: setup, turns, Contact, Promote/Intervene, win/lose | every rule in the digest has a passing test          |
| M5  | Effect ops, resolution queue, lobbies, WS play                | two browsers finish a game                           |
| M6  | Table UI, animations, holo/flow-field, reconnect              | feels snappy on mid hardware                         |
| M7  | Release: GHCR images, tagged GitHub releases, upgrade docs    | `docker compose pull` upgrades with migrations       |

## Release

- Semver tags (`v0.1.0`). A GitHub Actions workflow builds multi-arch images (amd64/arm64) to GHCR as
  `ghcr.io/<github-owner>/contact`, tagged `vX.Y.Z`, `X.Y` and `latest`. The release attaches `compose.yml` and
  `.env.example` and has generated notes.
- `<github-owner>` is the GitHub user or org that holds the repo, so it's whichever account you push it to. The workflow
  uses the built-in `GITHUB_TOKEN`, so no secrets are needed.
- Self-hosters run `docker compose pull && docker compose up -d`. Migrations run on start. `docs/ops.md` (M7) covers
  backups and upgrades.

## Open items

1. Official English regulation (v1.3.0 is mentioned online): do you have a copy? It would replace the guide as the source.
2. Check that the wiki allows bulk image fetching before building the "download all art" job.
3. GitHub account for the repo (`gh` isn't logged in on this VM; run `! gh auth login` when you're ready to publish).
4. Docker isn't installed on this VM, so images can only be tested in CI or on another host.
