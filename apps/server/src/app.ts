import cookie from '@fastify/cookie';
import Fastify from 'fastify';
import { cardFileSchema, cardQuerySchema } from '@contact/shared';
import { registerAuth, requireAdmin } from './auth.js';
import { searchCards, upsertCards } from './cards.js';
import type { Config } from './config.js';
import type { Db } from './db/index.js';

export async function buildApp(db: Db, cfg: Config) {
  const app = Fastify({ logger: process.env.NODE_ENV !== 'test', bodyLimit: 20 * 1024 * 1024 });
  await app.register(cookie);
  registerAuth(app, db, cfg);

  app.get('/api/health', async () => ({ ok: true }));

  app.get('/api/cards', async (req, reply) => {
    const q = cardQuerySchema.safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: 'invalid', issues: q.error.issues });
    return searchCards(db, q.data);
  });

  app.post('/api/admin/cards/import', async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const body = cardFileSchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid', issues: body.error.issues });
    return { imported: await upsertCards(db, body.data.cards) };
  });

  return app;
}
