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
