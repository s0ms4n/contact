import { buildApp } from './app.js';
import { seedFromDir } from './cards.js';
import { loadConfig } from './config.js';
import { createDb } from './db/index.js';

const cfg = loadConfig();
const { db } = await createDb(cfg.databaseUrl);
const seeded = await seedFromDir(db, cfg.cardDataDir);
const app = await buildApp(db, cfg);
app.log.info(`seeded ${seeded.cards} cards from ${seeded.files} file(s)`);
await app.listen({ port: cfg.port, host: cfg.host });
