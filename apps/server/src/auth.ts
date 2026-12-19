import { createHash, randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import { eq, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { credentialsSchema } from '@contact/shared';
import type { Config } from './config.js';
import { schema, type Db } from './db/index.js';

const { users, sessions } = schema;
const COOKIE = 'contact_session';
const SESSION_MS = 30 * 24 * 3600 * 1000;

export type SessionUser = { id: string; username: string; isAdmin: boolean };
declare module 'fastify' {
  interface FastifyRequest {
    user: SessionUser | null;
  }
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

async function startSession(db: Db, cfg: Config, reply: FastifyReply, userId: string) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_MS);
  await db.insert(sessions).values({ tokenHash: sha(token), userId, expiresAt });
  reply.setCookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: cfg.secureCookies,
    path: '/',
    expires: expiresAt,
  });
}

/** Tiny in-memory limiter: 10 failed logins per username+ip per 15 minutes. */
const failures = new Map<string, { n: number; reset: number }>();
const limited = (key: string) => {
  const f = failures.get(key);
  return !!f && f.reset > Date.now() && f.n >= 10;
};
const fail = (key: string) => {
  if (failures.size > 5000) for (const [k, v] of failures) if (v.reset <= Date.now()) failures.delete(k); // never grow without bound
  const f = failures.get(key);
  if (!f || f.reset <= Date.now()) failures.set(key, { n: 1, reset: Date.now() + 15 * 60_000 });
  else f.n++;
};

export function registerAuth(app: FastifyInstance, db: Db, cfg: Config) {
  app.decorateRequest('user', null);
  app.addHook('onRequest', async (req) => {
    const token = req.cookies[COOKIE];
    if (!token) return;
    const [row] = await db
      .select({ id: users.id, username: users.username, isAdmin: users.isAdmin, exp: sessions.expiresAt })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(eq(sessions.tokenHash, sha(token)));
    if (row && row.exp.getTime() > Date.now())
      req.user = { id: row.id, username: row.username, isAdmin: row.isAdmin };
  });

  app.post('/api/auth/register', async (req, reply) => {
    const body = credentialsSchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid', issues: body.error.issues });
    if (cfg.signup === 'closed' && (await db.select({ id: users.id }).from(users).limit(1)).length > 0)
      return reply.code(403).send({ error: 'signup-closed' }); // before the expensive hash
    const passwordHash = await hash(body.data.password);
    // Serialise registration so exactly one "first user" becomes admin, and apply the signup policy atomically.
    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(7001)`);
      const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`count(*)::int` }).from(users);
      if (n > 0 && cfg.signup === 'closed') return 'closed' as const;
      const [taken] = await tx
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(${users.username}) = ${body.data.username.toLowerCase()}`);
      if (taken) return 'taken' as const;
      const [u] = await tx
        .insert(users)
        .values({ username: body.data.username, passwordHash, isAdmin: n === 0 })
        .returning();
      return u!;
    });
    if (result === 'closed') return reply.code(403).send({ error: 'signup-closed' });
    if (result === 'taken') return reply.code(409).send({ error: 'username-taken' });
    await startSession(db, cfg, reply, result.id);
    return reply.code(201).send({ id: result.id, username: result.username, isAdmin: result.isAdmin });
  });

  app.post('/api/auth/login', async (req, reply) => {
    const body = credentialsSchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid' });
    const key = `${req.ip}:${body.data.username.toLowerCase()}`;
    if (limited(key)) return reply.code(429).send({ error: 'too-many-attempts' });
    const [u] = await db
      .select()
      .from(users)
      .where(sql`lower(${users.username}) = ${body.data.username.toLowerCase()}`);
    // Verify against a dummy hash for unknown users to keep timing similar.
    const ok = u
      ? await verify(u.passwordHash, body.data.password)
      : (await verify(DUMMY, body.data.password), false);
    if (!u || !ok) {
      fail(key);
      return reply.code(401).send({ error: 'bad-credentials' });
    }
    failures.delete(key);
    await startSession(db, cfg, reply, u.id);
    return { id: u.id, username: u.username, isAdmin: u.isAdmin };
  });

  app.post('/api/auth/logout', async (req, reply) => {
    const token = req.cookies[COOKIE];
    if (token) await db.delete(sessions).where(eq(sessions.tokenHash, sha(token)));
    reply.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  });

  app.get('/api/auth/me', async (req) => ({ user: req.user }));
}

// A real hash computed once, used only to equalise login timing for unknown usernames.
const DUMMY = await hash('contact-timing-equaliser');

export function requireUser(req: FastifyRequest, reply: FastifyReply) {
  if (!req.user) {
    reply.code(401).send({ error: 'unauthenticated' });
    return null;
  }
  return req.user;
}
export function requireAdmin(req: FastifyRequest, reply: FastifyReply) {
  const u = requireUser(req, reply);
  if (!u) return null;
  if (!u.isAdmin) {
    reply.code(403).send({ error: 'forbidden' });
    return null;
  }
  return u;
}
