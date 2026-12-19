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
2. **Art is downloaded once per install, in the background, and served from the local volume** (decided, built).
   - On first start the server walks every card's `artSource` and stores a thumbnail and a full image (WebP, as
     published; no image library needed) in the `ART_DIR` volume. Released cards come first. It's resumable and skips
     files already there.
   - **Polite by design**: one request at a time, `ART_DELAY_MS` (default 1500, minimum 250) between requests, backoff on
     429/5xx, an identifying User-Agent, a 5 MB cap, no redirects, and only hosts in `ART_HOSTS` (SSRF guard).
     A full fill is about 2,700 requests, roughly 70 minutes and 175 MB, once.
   - Visitors never touch the source: `GET /api/art/:number?size=thumb|full` serves from disk with immutable cache
     headers. A miss returns 404 (the UI shows a placeholder) and queues that card next, still rate-limited.
   - `GET /api/art/status` reports progress for an admin progress bar. `ART_SYNC=off` disables downloading.
   - The default source is PonyRec's image storage. Their permission hasn't been asked yet; see CARD-DATA.md.

## Rules engine: a shared table (see docs/SIMULATOR-DESIGN.md)

- **Players trigger card effects themselves**, as in a good tabletop simulator: they move cards between zones, tap, flip,
  add Inspiration/cost modifiers with a duration, attach Items, Presents and Treats, reveal or look at the top of the
  deck, and show what they mean with pings and targeting arrows. No per-card scripting is needed; card text is shown beside the card.
- **Automatic**: setup (shuffle, draw, mulligan, Plans, starting Scenes, coin flip), start of turn (untap, draw, add Scene),
  skipping Contact on turns 1-2, expiring "until end of turn / this Contact" modifiers, cleaning up Items and tokens
  when a character leaves, and the two ways to end a game (Stage IV, empty deck).
- **Contact helpers** (`boost`, `resolve_lane`, `promote`, `intervene`) do the arithmetic and bookkeeping but never apply card text.
- Rules mismatches produce **warnings**, not blocks. Hard errors exist only to keep the table consistent.
- Pure, seeded reducer `apply(ctx, state, actor, action) -> { state, events, warnings }`; hidden information is removed
  by `viewFor`/`redactEvents` before anything leaves the server. Replays, reconnects and undo come from the action log.
- Ambiguities are named rulings in `packages/engine/src/rulings.ts`.
- Typed effects parsed from card text (Appear, Farewell, Pre-plan, passive, tap-activated) stay in the data as hints
  for the UI (for example, highlighting a card's Appear text when it is played), not as automation.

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

| #   | Scope                                                                      | Done when                                                                                       |
| --- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| M0  | Repo, license, workspaces, lint/test, CI, this plan                        | `npm test` and lint green                                                                       |
| M1  | Card schema, importer, art pipeline, accounts                              | admin imports a sample set, users sign up and log in                                            |
| M2  | Collection viewer + editing + CSV                                          | filter/sort/profile pages smooth with 2k cards                                                  |
| M3  | Deck builder + validation + saved decks                                    | invalid decks are explained, legal ones saved                                                   |
| M4  | Table engine: setup, turns, zones, modifiers, Contact helpers, hidden info | **done** (31 tests)                                                                             |
| M5  | Lobbies, WebSocket play, action log, undo, reconnect, saved decks          | **done**: see docs/PROTOCOL.md; real sockets play setup, actions, undo, reconnect and a restart |
| M6  | Table UI, animations, holo/flow-field, reconnect                           | feels snappy on mid hardware                                                                    |
| M7  | Release: GHCR images, tagged GitHub releases, upgrade docs                 | `docker compose pull` upgrades with migrations                                                  |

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
