import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { requireUser } from './auth.js';
import { schema, type Db } from './db/index.js';

const { userAssets, users } = schema;

export const KINDS = ['mat', 'sleeve', 'scene', 'avatar'] as const;
export type Kind = (typeof KINDS)[number];
/** Largest upload per kind, in bytes. The web app resizes before sending, so real files are far smaller. */
export const MAX_BYTES: Record<Kind, number> = {
  mat: 1_500_000,
  sleeve: 500_000,
  scene: 500_000,
  avatar: 200_000,
};

const isKind = (k: string): k is Kind => (KINDS as readonly string[]).includes(k);

/** What the file really is, from its first bytes (never from what the client claims). SVG and anything else is refused. */
export function sniffImage(b: Uint8Array): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  const at = (i: number, ...v: number[]) => v.every((x, k) => b[i + k] === x);
  if (b.length > 12 && at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (b.length > 12 && at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (b.length > 12 && at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  return null;
}

/**
 * A player's table look. Anyone signed in can see anyone's (it is shown to opponents at the table); only you can
 * change yours.
 */
export function registerAppearance(app: FastifyInstance, db: Db) {
  app.addContentTypeParser(
    ['image/png', 'image/jpeg', 'image/webp'],
    { parseAs: 'buffer', bodyLimit: 2_000_000 },
    (_req, body, done) => done(null, body),
  );

  app.put<{ Params: { kind: string } }>('/api/me/appearance/:kind', async (req, reply) => {
    const u = requireUser(req, reply);
    if (!u) return;
    const kind = req.params.kind;
    if (!isKind(kind)) return reply.code(404).send({ error: 'unknown-kind' });
    const body = req.body;
    if (!(body instanceof Uint8Array))
      return reply.code(415).send({ error: 'unsupported-type', message: 'Send a PNG, JPEG or WebP image' });
    if (body.length > MAX_BYTES[kind])
      return reply
        .code(413)
        .send({ error: 'too-large', message: `That image is over ${Math.round(MAX_BYTES[kind] / 1000)} KB` });
    const mime = sniffImage(body);
    if (!mime)
      return reply
        .code(415)
        .send({ error: 'unsupported-type', message: 'That does not look like a PNG, JPEG or WebP image' });
    const [prev] = await db
      .select({ v: userAssets.version })
      .from(userAssets)
      .where(and(eq(userAssets.userId, u.id), eq(userAssets.kind, kind)));
    const version = (prev?.v ?? 0) + 1;
    await db
      .insert(userAssets)
      .values({ userId: u.id, kind, mime, data: new Uint8Array(body), version })
      .onConflictDoUpdate({
        target: [userAssets.userId, userAssets.kind],
        set: { mime, data: new Uint8Array(body), version, updatedAt: new Date() },
      });
    return { kind, version };
  });

  app.delete<{ Params: { kind: string } }>('/api/me/appearance/:kind', async (req, reply) => {
    const u = requireUser(req, reply);
    if (!u) return;
    if (!isKind(req.params.kind)) return reply.code(404).send({ error: 'unknown-kind' });
    await db.delete(userAssets).where(and(eq(userAssets.userId, u.id), eq(userAssets.kind, req.params.kind)));
    return { ok: true };
  });

  /** Which pieces a player has set, as version numbers (null: none). */
  app.get<{ Params: { username: string } }>('/api/users/:username/appearance', async (req, reply) => {
    if (!requireUser(req, reply)) return;
    const [user] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, req.params.username));
    const out: Record<Kind, number | null> = { mat: null, sleeve: null, scene: null, avatar: null };
    if (user) {
      const rows = await db
        .select({ kind: userAssets.kind, version: userAssets.version })
        .from(userAssets)
        .where(eq(userAssets.userId, user.id));
      for (const r of rows) if (isKind(r.kind)) out[r.kind] = r.version;
    }
    return out; // an unknown user looks the same as one with nothing set
  });

  app.get<{ Params: { username: string; kind: string }; Querystring: { v?: string } }>(
    '/api/users/:username/appearance/:kind',
    async (req, reply) => {
      if (!requireUser(req, reply)) return;
      if (!isKind(req.params.kind)) return reply.code(404).send({ error: 'unknown-kind' });
      const [user] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.username, req.params.username));
      const [row] = user
        ? await db
            .select()
            .from(userAssets)
            .where(and(eq(userAssets.userId, user.id), eq(userAssets.kind, req.params.kind)))
        : [];
      if (!row) return reply.code(404).send({ error: 'not-set' });
      return (
        reply
          .header('content-type', row.mime)
          .header('x-content-type-options', 'nosniff')
          // the URL carries the version, so a given URL never changes
          .header('cache-control', req.query.v ? 'private, max-age=31536000, immutable' : 'private, no-cache')
          .send(Buffer.from(row.data))
      );
    },
  );
}
