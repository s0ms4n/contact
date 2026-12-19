# Contact

Self-hosted collection manager, deck builder and online simulator for the Kayou My Little Pony TCG.

Status: planning and scaffolding (M0). See [docs/PLAN.md](docs/PLAN.md) for the roadmap and
[docs/RULES-DIGEST.md](docs/RULES-DIGEST.md) for how the official rules map to the engine.

## Layout

- `packages/engine`: pure TypeScript rules engine (deck validation done, game state next)
- `packages/shared`: zod schemas for cards and the API
- `apps/server`: Fastify API (accounts, cards, admin import); `apps/web` comes next
- `data/cards`: card data, loaded on server start

## Build and test

```
npm install
npm test          # all workspaces
npm run typecheck
npm run format
npm run dev -w @contact/server   # http://david-dev:3000, embedded DB in apps/server/data
```

Config (env): `PORT`, `HOST`, `DATABASE_URL` (`postgres://...` or `file:path`), `SIGNUP` (`open`|`closed`),
`SECURE_COOKIES`, `CARD_DATA_DIR`, `ART_DIR`, `ART_SYNC` (`on`|`off`), `ART_DELAY_MS`, `ART_HOSTS`.
Card art downloads slowly in the background on first start (about 70 minutes, 175 MB) and is then served locally. The first account registered becomes the admin.

## License

Apache-2.0, see [LICENSE](LICENSE) and [NOTICE](NOTICE). Forks are welcome; keep the NOTICE and credit this repo.
Unofficial fan project, not affiliated with Hasbro or Kayou. No card text or artwork is included.

## Collections

Each account has a collection (normal and foil copies per card, up to 99 each). The web app edits it at `/collection`:
per-set progress, owned/missing filters, CSV or pasted-list import (add to, or replace, counts) and CSV export.
Other players can view it at `/collection/<username>` unless the owner sets it to private (it then looks like a missing user).
API: `GET /api/collection`, `PUT /api/collection/:number`, `POST /api/collection/import`,
`GET /api/users/:username/collection`, `GET`/`PUT /api/me/settings`.

## Decks

`/decks` lists your decks; `/decks/<id>` is the builder. A legal deck is 1 Main Character, 50 Main Deck cards (Characters,
Events, Items), 15 Scenes and 4 Story cards (one title, stages I to IV), with at most 4 copies of a card (all printings of a
card share the limit; Everyday Scenes are unlimited). The builder checks these live with the same `validateDeck` the server and
game use, refuses a fifth copy, saves automatically, and reminds you of cards you don't own without blocking you. Decks can be
copied out and pasted in as plain text (`4 BP01-C01 Twilight Sparkle`, with optional zone headings).

## Testing

- `npm test` runs the engine, shared, server and web unit tests.
- `npm run e2e -w @contact/web` runs the browser tests (Playwright, headless Chromium). It starts its own API with an
  in-memory database and no art downloads, plus the web dev server, on ports 3410 and 5410, so it never touches a running
  instance. First time: `npx playwright install chromium-headless-shell` (and the browser's system libraries, if the machine lacks them).
