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
app.log.info(`seeded ${seeded.cards} cards from ${seeded.files} file(s)`);
await app.listen({ port: cfg.port, host: cfg.host });
void art.run().catch((e) => app.log.error(e, 'art sync stopped'));
