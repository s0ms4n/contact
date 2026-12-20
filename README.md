# Contact

Forewarning from the author: I am no cs engineer, this repo is like 90% vibe coded so please use at your own digression. I only started this project because I needed a platform to play the MLP TCG online with my friends. If you are looking for the same thing, welcome, and I hope you enjoy. I'll try to make sure this stays up to date and running smooth and performant.

A self-hosted home for the Kayou My Little Pony trading card game: keep your **collection**, build **decks**, and **play
1v1 online** against friends on a shared virtual table. One Docker container (plus a database), no accounts anywhere
but your own server.

> Contact is an unofficial fan project. It is not affiliated with Hasbro or Kayou. See [Legal](#legal).

## What you get

- **Card browser**: every card, sortable and filterable (name, set, type, rarity, cost, Inspiration, keywords, text), grid or
  table view, with the official art once it has been downloaded. Rarer cards get a foil shimmer that never hides the text.
- **Collections**: normal and foil copies per card, per-set progress, owned/missing filters, CSV or pasted-list import and
  export, and a profile page at `/collection/<username>`. A collection is public by default: anyone with the link can open
  it, signed in or not, and signed-in players find them on the **Players** page. Each person can switch theirs to private.
- **Deck builder**: live legality checks (1 Main Character, 50 Main Deck, 15 Scenes, a 4-stage Story), cost curve, a
  Story picker, reminders for cards you do not own, autosave, and copy/paste of plain-text lists.
- **Online simulator**: create a table, send a code or invite link, pick decks and play. The table follows the way you
  play with real cards: **you trigger effects yourself** and show them with pings, arrows, tapping, counters, modifiers and
  the resolution zone. Only mechanical steps are automatic (drawing, untapping, adding a Scene, comparing Contact totals).
  You can never move your opponent's cards; point at one and they retire it. Hidden information (hands, decks, Plans) is
  never sent to the other player. Undo needs your opponent's agreement. Dropped connections reconnect by themselves and
  games survive a server restart.
- **Your table look**: upload a play mat, a deck sleeve and a Scene sleeve in Settings; your opponent sees them. The same
  page has a card-size slider for the card list, your collection and the deck builder.

## Run it with Docker

```sh
docker compose up -d      # with docker-compose.yml from this repository; it pulls the published image
```

Open <http://localhost:8420>. **The first account you register is the administrator**, so create yours before you share the
address. Details, settings, HTTPS, backups and updating are in [docs/DEPLOY.md](docs/DEPLOY.md).

Card art is not in the image. By default the server downloads it once, slowly (about 70 minutes, 175 MB), into a volume and
serves it from there. Set `ART_SYNC=off` to skip that and use placeholders.

## Develop

Needs Node 26 (see `.nvmrc` if present) and npm. No database server is needed: development uses an embedded Postgres
(PGlite).

```sh
npm install
npm run dev -w @contact/server     # API on :3000
npm run dev -w @contact/web        # web app on :5173, proxies /api and /ws to the API
npm test                            # unit tests for every package
npm run typecheck
npm run build                       # production build of the web app
npm run e2e -w @contact/web         # browser tests (see Testing)
```

Layout:

| Folder            | What                                                                                          |
| ----------------- | --------------------------------------------------------------------------------------------- |
| `packages/engine` | Pure TypeScript rules engine, shared by the server (authoritative) and the browser            |
| `packages/shared` | Card and API schemas (zod), the WebSocket protocol                                            |
| `apps/server`     | Fastify API + WebSocket server, accounts, collections, decks, art cache, serves the web build |
| `apps/web`        | React + Vite + Tailwind web app                                                               |
| `data/cards`      | Card data, loaded into the database on start                                                  |
| `docs`            | Plan, rules digest, simulator design, WebSocket protocol, deployment                          |

## Configuration

Environment variables for the server (the Docker image has working defaults):

| Variable         | Default              | Meaning                                                                         |
| ---------------- | -------------------- | ------------------------------------------------------------------------------- |
| `PORT`, `HOST`   | `3000`, `0.0.0.0`    | Where to listen                                                                 |
| `DATABASE_URL`   | `file:./data/pglite` | `postgres://user:pass@host/db` for Postgres, or `file:path` for embedded PGlite |
| `SIGNUP`         | `open`               | `closed`: only the first (admin) account can ever register                      |
| `TRUST_PROXY`    | `false`              | `true` behind a reverse proxy, so login limits see each visitor's real address  |
| `SECURE_COOKIES` | `false`              | Set `true` when served over HTTPS                                               |
| `ART_SYNC`       | `on`                 | `off` stops background art downloads (cached art is still served)               |
| `ART_DIR`        | `./data/art`         | Where art is cached (a volume in Docker)                                        |
| `ART_DELAY_MS`   | `1500`               | Pause between art requests (minimum 250)                                        |
| `ART_HOSTS`      | the default art host | Comma-separated hosts art may be fetched from                                   |
| `CARD_DATA_DIR`  | `../../data/cards`   | Card JSON loaded on start                                                       |
| `WEB_DIR`        | `../web/dist`        | The built web app to serve; ignored if missing (development uses Vite)          |

## Testing

- `npm test` runs engine, shared, server and web unit tests. The engine includes a fuzz test that plays thousands of random
  games and checks that no card is lost or duplicated and no player ever receives a hidden card (`FUZZ_SEEDS=2000 npx vitest
run src/game/fuzz.test.ts` in `packages/engine` for a long run).
- `npm run e2e -w @contact/web` runs the browser tests (Playwright, headless Chromium) against its own in-memory API and web
  server on ports 3410/5410. Set `E2E_BASE_URL=http://host:port` to run the same tests against a server you started yourself,
  for example the production build on Postgres. First time: `npx playwright install chromium-headless-shell`.
- The suite covers sign-in, browsing, collections, deck building, the lobby, two-player games (including full games to a
  Story victory, Contact, boosts, undo, pings and arrows), dropped connections and recovery, mats and sleeves, and
  what each player is allowed to see.

## Documentation

[docs/DEPLOY.md](docs/DEPLOY.md) (running it) · [docs/SIMULATOR-DESIGN.md](docs/SIMULATOR-DESIGN.md) (how the table works) ·
[docs/PROTOCOL.md](docs/PROTOCOL.md) (WebSocket protocol) · [docs/RULES-DIGEST.md](docs/RULES-DIGEST.md) (rules to engine) ·
[docs/CARD-DATA.md](docs/CARD-DATA.md) (where the data comes from) · [docs/PLAN.md](docs/PLAN.md) (roadmap)

## Legal

Code: Apache-2.0, see [LICENSE](LICENSE) and [NOTICE](NOTICE). Forks are welcome; keep the NOTICE and credit this repo.

Card data in `data/cards` is a community compilation under CC BY-SA 4.0 with its own license and credits (see
`data/cards/CREDITS.md`). No card artwork is in this repository or the Docker image; each installation downloads art from the
configured source on its own. "My Little Pony", card names, card text and artwork belong to Hasbro and Kayou. This is an
unofficial fan project, not affiliated with, endorsed by or sponsored by any rights holder.
