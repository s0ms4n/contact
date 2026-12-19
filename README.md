# Contact

Self-hosted collection manager, deck builder and online simulator for the Kayou My Little Pony TCG.

Status: planning and scaffolding (M0). See [docs/PLAN.md](docs/PLAN.md) for the roadmap and
[docs/RULES-DIGEST.md](docs/RULES-DIGEST.md) for how the official rules map to the engine.

## Layout

- `packages/engine`: pure TypeScript rules engine (deck validation done, game state next)
- `apps/server`, `apps/web`: not created yet (M1)

## Build and test

```
npm install
npm test          # all workspaces
npm run typecheck
npm run format
```

## License

Apache-2.0, see [LICENSE](LICENSE) and [NOTICE](NOTICE). Forks are welcome; keep the NOTICE and credit this repo.
Unofficial fan project, not affiliated with Hasbro or Kayou. No card text or artwork is included.
