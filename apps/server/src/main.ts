import { buildApp } from './app.js';
import { ArtSync } from './art.js';
import { seedFromDir } from './cards.js';
import { loadConfig } from './config.js';
import { createDb } from './db/index.js';

const cfg = loadConfig();
const { db } = await createDb(cfg.databaseUrl);
const seeded = await seedFromDir(db, cfg.cardDataDir);
const art = new ArtSync(db, cfg);
const app = await buildApp(db, cfg, art);
const restored = await app.tables.restore();
app.log.info(`restored ${restored} game(s) in progress`);
app.log.info(`seeded ${seeded.cards} cards from ${seeded.files} file(s)`);
await app.listen({ port: cfg.port, host: cfg.host });
void art.run().catch((e) => app.log.error(e, 'art sync stopped'));

// `docker stop` sends SIGTERM: close cleanly so games in progress are written to the database first.
for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.once(sig, () => {
    app.log.info(`${sig}: shutting down`);
    app.close().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  });
}
