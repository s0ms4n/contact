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
   - The default source is the image host in the card data, used with its operator's agreement (see CARD-DATA.md). Images are
     never redistributed and the project does not credit that host for them, at the operator's request.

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

## Customization: mats and sleeves (shipped in 1.0, optional, per player)

A player can personalize their side of the table. Everything falls back to the default look.

- **Three slots per user**: _mat_ (behind your half of the table), _sleeve_ (the back of your deck, hand and Plans) and
  _scene sleeve_ (the back of your Scene Deck and face-down Scenes).
- **Set in Settings** (account menu), never in the lobby or during a game. The browser shrinks and, for sleeves, crops the
  picture to card shape before uploading (WebP), so the server needs no image library and uploads stay small.
- **Server** (`apps/server/src/appearance.ts`): `PUT /api/me/appearance/:kind` takes the raw image, accepts only PNG, JPEG and
  WebP checked by file signature (SVG and everything else is refused), caps size (mat 1.5 MB, sleeves 500 KB), and stores it in
  the `user_assets` table with a version number. `GET /api/users/:username/appearance[/:kind]` is for signed-in players, served with `nosniff`
  and immutable caching keyed on the version.
- **Seen by your opponent**: the table loads both seats' looks. Not built: a per-viewer switch to hide opponents' images,
  per-user storage caps and admin removal. They can be added if people upload things others do not want to see.

## Milestones

| #   | Scope                                                                                                                                                                              | Done when                                                                                                                                         |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| M0  | Repo, license, workspaces, lint/test, CI, this plan                                                                                                                                | `npm test` and lint green                                                                                                                         |
| M1  | Card schema, importer, art pipeline, accounts                                                                                                                                      | admin imports a sample set, users sign up and log in                                                                                              |
| M2  | Collection viewer + editing + CSV                                                                                                                                                  | **done**: collection page, per-set progress, CSV/list import and export, public viewing, privacy toggle                                           |
| M3  | Deck builder + validation + saved decks                                                                                                                                            | **done**: deck builder with live rule checks, autosave, text import/export, collection reminder, cost curve                                       |
| M4  | Table engine: setup, turns, zones, modifiers, Contact helpers, hidden info                                                                                                         | **done** (31 tests)                                                                                                                               |
| M5  | Lobbies, WebSocket play, action log, undo, reconnect, saved decks                                                                                                                  | **done**: see docs/PROTOCOL.md; real sockets play setup, actions, undo, reconnect and a restart                                                   |
| M6  | Web app, in this order: (1) login + card browser/collection with holo effect, (2) deck builder, (3) lobby + game table with the resolution zone, animations, flow-field, reconnect | **done**: card browser, collection, deck builder, lobby and the game table with the resolution zone, pings, arrows, log, chat, undo and reconnect |
| M6b | Customization: uploaded mats, sleeves and scene sleeves (see above)                                                                                                                | **done**                                                                                                                                          |
| M7  | Release: GHCR images, tagged GitHub releases, upgrade docs                                                                                                                         | **ready**: Dockerfile, compose, CI and release workflows and `docs/DEPLOY.md` are written; publishing waits for a GitHub login                    |

## Release

- Semver tags (`v0.1.0`). A GitHub Actions workflow builds multi-arch images (amd64/arm64) to GHCR as
  `ghcr.io/<github-owner>/contact`, tagged `vX.Y.Z`, `X.Y` and `latest`. The release attaches `compose.yml` and
  `.env.example` and has generated notes.
- `<github-owner>` is the GitHub user or org that holds the repo, so it's whichever account you push it to. The workflow
  uses the built-in `GITHUB_TOKEN`, so no secrets are needed.
- Self-hosters run `docker compose pull && docker compose up -d`. Migrations run on start. `docs/ops.md` (M7) covers
  backups and upgrades.

## Next update

Requested for the next release, not started:

- **Scene and token cards in collections.** Collectors can add Scene cards and token cards to their collection, with
  the same normal/foil counts, progress and import/export as other cards. Check first how the collection API,
  per-set progress and CSV import treat these types today. Decided: tokens (the `TK` set) and Scenes **do count**
  towards set completion.
- **Rules link to PonyRec's ruleset** (https://ponyrec.net/rules): added as a link in the app (see the changelog for the
  release it ships in).

## Open items

1. Official English regulation (v1.3.0 is mentioned online): do you have a copy? It would replace the guide as the source.
2. Check that the wiki allows bulk image fetching before building the "download all art" job.
3. GitHub account for the repo (`gh` isn't logged in on this VM; run `! gh auth login` when you're ready to publish).
4. Docker can't run on this VM (the kernel blocks unprivileged user namespaces), so the Dockerfile was checked by running its steps by hand (`npm ci`, build, `npm prune --omit=dev`, start) and the compose stack's database path was tested against a real Postgres 18. The image itself is first built on a Docker host or in CI.
