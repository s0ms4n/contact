import cookie from '@fastify/cookie';
import Fastify from 'fastify';
import { cardFileSchema, cardQuerySchema } from '@contact/shared';
import { ArtSync, readArt } from './art.js';
import { registerAuth, requireAdmin, requireUser } from './auth.js';
import { searchCards, upsertCards } from './cards.js';
import { loadDefs } from './defs.js';
import { registerAppearance } from './appearance.js';
import { registerCollection } from './collection.js';
import { registerDecks } from './decks.js';
import { TableManager } from './tables.js';
import { registerWeb } from './web.js';
import { registerWs } from './ws.js';
import type { Config } from './config.js';
import { readFileSync } from 'node:fs';

/** The release number, from this package's own package.json (it sits next to src/ in the image too). */
export const SERVER_VERSION: string = (() => {
  try {
    const p = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
      version?: string;
    };
    return p.version ?? 'unknown';
  } catch {
    return 'unknown';
  }
})();
import { schema, type Db } from './db/index.js';
import { eq } from 'drizzle-orm';

export async function buildApp(db: Db, cfg: Config, art = new ArtSync(db, cfg)) {
  const app = Fastify({
    logger: process.env.NODE_ENV !== 'test',
    bodyLimit: 20 * 1024 * 1024,
    trustProxy: cfg.trustProxy ?? false,
  });
  await app.register(cookie);
  registerAuth(app, db, cfg);
  let defs = await loadDefs(db);
  const tables = new TableManager(db, () => defs, cfg.tableSaveDelayMs);
  registerDecks(app, db, () => defs);
  registerCollection(app, db, () => defs);
  registerAppearance(app, db);
  await registerWs(app, tables);

  app.get('/api/health', async () => ({ ok: true }));
  // which release this server is (shown in Settings); signed-in people only
  app.get('/api/version', async (req, reply) => {
    if (!requireUser(req, reply)) return;
    return { version: SERVER_VERSION };
  });
  registerWeb(app, cfg.webDir);

  app.get('/api/art/status', async () => art.status());

  // Card art is served only from the local volume. A miss queues the card for the (rate-limited) background fetch.
  app.get<{ Params: { number: string }; Querystring: { size?: string } }>(
    '/api/art/:number',
    async (req, reply) => {
      const size = req.query.size === 'full' ? 'full' : 'thumb';
      const number = req.params.number;
      const buf = await readArt(cfg.artDir, size, number);
      if (!buf) {
        const [known] = await db
          .select({ n: schema.cards.number })
          .from(schema.cards)
          .where(eq(schema.cards.number, number));
        if (known) art.request(number);
        return reply.code(404).header('cache-control', 'no-store').send({ error: 'art-not-cached' });
      }
      return reply
        .header('content-type', 'image/webp')
        .header('cache-control', 'public, max-age=31536000, immutable')
        .send(buf);
    },
  );

  // Postgres cannot store NUL characters in text, so refuse them up front instead of failing deep in a query.
  app.addHook('preValidation', async (req, reply) => {
    if (
      req.url.includes('%00') ||
      (req.body !== undefined && !Buffer.isBuffer(req.body) && JSON.stringify(req.body)?.includes('\\u0000'))
    ) {
      return reply.code(400).send({ error: 'invalid', message: 'Null characters are not allowed' });
    }
  });

  app.addHook('onClose', async () => {
    art.stop();
    await tables.close();
  });
  app.decorate('tables', tables);

  app.get('/api/cards', async (req, reply) => {
    const q = cardQuerySchema.safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: 'invalid', issues: q.error.issues });
    const r = await searchCards(db, q.data);
    // The source URL of the art is an implementation detail of the server's art cache; clients use /api/art/:number.
    return { total: r.total, cards: r.cards.map(({ artSource: _src, ...card }) => card) };
  });

  app.post('/api/admin/cards/import', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const body = cardFileSchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid', issues: body.error.issues });
    const imported = await upsertCards(db, body.data.cards);
    defs = await loadDefs(db);
    return { imported };
  });

  return app;
}

declare module 'fastify' {
  interface FastifyInstance {
    tables: TableManager;
  }
}
