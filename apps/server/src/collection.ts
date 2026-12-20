import { and, asc, eq, ilike, inArray, ne, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { CardDef } from '@contact/engine';
import {
  MAX_COPIES,
  collectionImportSchema,
  collectionSetSchema,
  profileSettingsSchema,
  type CollectionEntry,
} from '@contact/shared';
import { requireUser } from './auth.js';
import { schema, type Db } from './db/index.js';

const { collectionEntries: ce, users } = schema;

const list = async (db: Db, userId: string): Promise<CollectionEntry[]> =>
  (await db.select().from(ce).where(eq(ce.userId, userId))).map((r) => ({
    number: r.cardNumber,
    qty: r.qty,
    foilQty: r.foilQty,
  }));

export function registerCollection(app: FastifyInstance, db: Db, defs: () => ReadonlyMap<string, CardDef>) {
  app.get('/api/collection', async (req, reply) => {
    const u = requireUser(req, reply);
    if (!u) return;
    return { entries: await list(db, u.id) };
  });

  app.put<{ Params: { number: string } }>('/api/collection/:number', async (req, reply) => {
    const u = requireUser(req, reply);
    if (!u) return;
    const body = collectionSetSchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    const number = req.params.number;
    if (!defs().has(number)) return reply.code(404).send({ error: 'no-such-card' });
    const { qty, foilQty } = body.data;
    if (qty === 0 && foilQty === 0) {
      await db.delete(ce).where(and(eq(ce.userId, u.id), eq(ce.cardNumber, number)));
    } else {
      await db
        .insert(ce)
        .values({ userId: u.id, cardNumber: number, qty, foilQty })
        .onConflictDoUpdate({ target: [ce.userId, ce.cardNumber], set: { qty, foilQty } });
    }
    return { number, qty, foilQty };
  });

  app.post('/api/collection/import', async (req, reply) => {
    const u = requireUser(req, reply);
    if (!u) return;
    const body = collectionImportSchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    const known = defs();

    // Merge duplicate lines for the same card, then split off numbers we don't have.
    const wanted = new Map<string, { qty: number; foilQty: number }>();
    const unknown = new Set<string>();
    for (const e of body.data.entries) {
      if (!known.has(e.number)) {
        unknown.add(e.number);
        continue;
      }
      const w = wanted.get(e.number) ?? { qty: 0, foilQty: 0 };
      w.qty += e.qty;
      w.foilQty += e.foilQty;
      wanted.set(e.number, w);
    }

    const have = new Map((await list(db, u.id)).map((e) => [e.number, e]));
    const rows = [...wanted].map(([cardNumber, w]) => {
      const cur = have.get(cardNumber);
      const add = body.data.mode === 'add';
      return {
        userId: u.id,
        cardNumber,
        qty: Math.min(MAX_COPIES, w.qty + (add ? (cur?.qty ?? 0) : 0)),
        foilQty: Math.min(MAX_COPIES, w.foilQty + (add ? (cur?.foilQty ?? 0) : 0)),
      };
    });
    const empty = rows.filter((r) => r.qty === 0 && r.foilQty === 0).map((r) => r.cardNumber);
    const keep = rows.filter((r) => r.qty > 0 || r.foilQty > 0);
    for (let i = 0; i < keep.length; i += 500) {
      await db
        .insert(ce)
        .values(keep.slice(i, i + 500))
        .onConflictDoUpdate({
          target: [ce.userId, ce.cardNumber],
          set: { qty: sql`excluded.qty`, foilQty: sql`excluded.foil_qty` },
        });
    }
    if (empty.length) await db.delete(ce).where(and(eq(ce.userId, u.id), inArray(ce.cardNumber, empty)));
    return { applied: rows.length, unknown: [...unknown].slice(0, 200), unknownCount: unknown.size };
  });

  /** Another player's collection. Private profiles look exactly like missing ones, also to people not signed in. */
  app.get<{ Params: { username: string } }>('/api/users/:username/collection', async (req, reply) => {
    // No sign-in needed: a collection its owner has made public is a page anyone with the link can open.
    const [owner] = await db.select().from(users).where(eq(users.username, req.params.username)).limit(1);
    if (!owner || (owner.visibility !== 'public' && owner.id !== req.user?.id)) {
      return reply.code(404).send({ error: 'no-such-user' });
    }
    return { username: owner.username, visibility: owner.visibility, entries: await list(db, owner.id) };
  });

  /** The other players whose collections can be viewed (public profiles only), so people can find each other. */
  app.get<{ Querystring: { q?: string } }>('/api/players', async (req, reply) => {
    const viewer = requireUser(req, reply);
    if (!viewer) return;
    const q = String(req.query.q ?? '')
      .trim()
      .slice(0, 40);
    const like = `%${q.replace(/[%_\\]/g, '\\$&')}%`;
    const rows = await db
      .select({
        username: users.username,
        distinct: sql<number>`count(${ce.cardNumber}) filter (where ${ce.qty} + ${ce.foilQty} > 0)::int`,
        copies: sql<number>`coalesce(sum(${ce.qty} + ${ce.foilQty}), 0)::int`,
      })
      .from(users)
      .leftJoin(ce, eq(ce.userId, users.id))
      .where(
        and(
          eq(users.visibility, 'public'),
          ne(users.id, viewer.id),
          q ? ilike(users.username, like) : undefined,
        ),
      )
      .groupBy(users.id, users.username)
      .orderBy(asc(users.username))
      .limit(100);
    return { players: rows };
  });

  app.get('/api/me/settings', async (req, reply) => {
    const u = requireUser(req, reply);
    if (!u) return;
    const [row] = await db
      .select({ visibility: users.visibility })
      .from(users)
      .where(eq(users.id, u.id))
      .limit(1);
    return { visibility: row?.visibility ?? 'public' };
  });

  app.put('/api/me/settings', async (req, reply) => {
    const u = requireUser(req, reply);
    if (!u) return;
    const body = profileSettingsSchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    await db.update(users).set({ visibility: body.data.visibility }).where(eq(users.id, u.id));
    return body.data;
  });
}
