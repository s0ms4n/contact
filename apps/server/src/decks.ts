import { and, eq, desc } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { validateDeck, type CardDef, type DeckList } from '@contact/engine';
import { deckInputSchema, type DeckInput } from '@contact/shared';
import { requireUser } from './auth.js';
import { schema, type Db } from './db/index.js';

const { decks } = schema;
type Row = typeof decks.$inferSelect;

export const rowToList = (r: Row): DeckList => ({
  mainCharacter: r.mainCharacter,
  main: r.main,
  scene: r.scene,
  story: r.story,
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const toValues = (i: DeckInput) => ({
  name: i.name,
  mainCharacter: i.list.mainCharacter,
  main: i.list.main,
  scene: i.list.scene,
  story: i.list.story,
  updatedAt: new Date(),
});

export function registerDecks(app: FastifyInstance, db: Db, defs: () => ReadonlyMap<string, CardDef>) {
  /** A deck may be saved while it's still a draft; `issues` says what is wrong, and only issue-free decks can be played. */
  const summary = (r: Row) => {
    const issues = validateDeck(rowToList(r), defs());
    return {
      id: r.id,
      name: r.name,
      updatedAt: r.updatedAt,
      valid: issues.length === 0,
      issues,
      list: rowToList(r),
    };
  };

  app.get('/api/decks', async (req, reply) => {
    const u = requireUser(req, reply);
    if (!u) return;
    const rows = await db.select().from(decks).where(eq(decks.userId, u.id)).orderBy(desc(decks.updatedAt));
    return { decks: rows.map(summary) };
  });

  app.post('/api/decks', async (req, reply) => {
    const u = requireUser(req, reply);
    if (!u) return;
    const body = deckInputSchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid', issues: body.error.issues });
    const [row] = await db
      .insert(decks)
      .values({ userId: u.id, ...toValues(body.data) })
      .returning();
    return reply.code(201).send(summary(row!));
  });

  app.put<{ Params: { id: string } }>('/api/decks/:id', async (req, reply) => {
    const u = requireUser(req, reply);
    if (!u) return;
    if (!UUID.test(req.params.id)) return reply.code(404).send({ error: 'not-found' });
    const body = deckInputSchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid', issues: body.error.issues });
    const [row] = await db
      .update(decks)
      .set(toValues(body.data))
      .where(and(eq(decks.id, req.params.id), eq(decks.userId, u.id)))
      .returning();
    return row ? summary(row) : reply.code(404).send({ error: 'not-found' });
  });

  app.delete<{ Params: { id: string } }>('/api/decks/:id', async (req, reply) => {
    const u = requireUser(req, reply);
    if (!u) return;
    if (!UUID.test(req.params.id)) return reply.code(404).send({ error: 'not-found' });
    const gone = await db
      .delete(decks)
      .where(and(eq(decks.id, req.params.id), eq(decks.userId, u.id)))
      .returning({ id: decks.id });
    return gone.length ? { ok: true } : reply.code(404).send({ error: 'not-found' });
  });
}

/** Load a deck for `userId` (null if it isn't theirs). */
export async function loadDeck(db: Db, userId: string, deckId: string) {
  const [r] = await db
    .select()
    .from(decks)
    .where(and(eq(decks.id, deckId), eq(decks.userId, userId)));
  return r ? { name: r.name, list: rowToList(r) } : null;
}
