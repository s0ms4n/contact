# MLP TCG

Self-hosted collection manager, deck builder and online simulator for the Kayou My Little Pony TCG.

Status: planning and scaffolding (M0). See [docs/PLAN.md](docs/PLAN.md) for the roadmap and
[docs/RULES-DIGEST.md](docs/RULES-DIGEST.md) for how the official rules map to the engine.

## Layout
- `packages/engine`: pure TypeScript rules engine (deck validation done, game state next)
- `apps/server`, `apps/web`: not created yet (M1)

## Build and test
Nothing installs yet. Dependencies (TypeScript, Vitest, then Fastify, React, Drizzle, Postgres driver) are added
milestone by milestone, after approval.
