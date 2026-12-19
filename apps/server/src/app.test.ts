import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import type { Config } from './config.js';
import { createDb } from './db/index.js';

const cfg: Config = {
  port: 0,
  host: '127.0.0.1',
  databaseUrl: 'memory://',
  signup: 'open',
  secureCookies: false,
  cardDataDir: '',
  artDir: '',
  webDir: '',
  artSync: 'off',
  artDelayMs: 250,
  artHosts: [],
  tableSaveDelayMs: 20,
};

type App = Awaited<ReturnType<typeof buildApp>>;
let app: App;
let close: () => Promise<void>;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  const d = await createDb('memory://');
  close = d.close;
  app = await buildApp(d.db, cfg);
});
afterAll(async () => {
  await app.close();
  await close();
});

const cookieOf = (res: { cookies: { name: string; value: string }[] }) =>
  res.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
const post = (url: string, payload: unknown, cookie?: string) =>
  app.inject({ method: 'POST', url, payload: payload as object, headers: cookie ? { cookie } : {} });

describe('auth', () => {
  let adminCookie = '';
  let userCookie = '';

  it('first user becomes admin, second does not', async () => {
    const a = await post('/api/auth/register', { username: 'Alice', password: 'correct horse' });
    expect(a.statusCode).toBe(201);
    expect(a.json().isAdmin).toBe(true);
    adminCookie = cookieOf(a);
    const b = await post('/api/auth/register', { username: 'bob', password: 'battery staple' });
    expect(b.json().isAdmin).toBe(false);
    userCookie = cookieOf(b);
  });

  it('rejects duplicate usernames case-insensitively and weak input', async () => {
    expect(
      (await post('/api/auth/register', { username: 'ALICE', password: 'whatever123' })).statusCode,
    ).toBe(409);
    expect((await post('/api/auth/register', { username: 'x', password: 'short' })).statusCode).toBe(400);
  });

  it('logs in, reads the session, logs out', async () => {
    expect(
      (await post('/api/auth/login', { username: 'alice', password: 'wrong password' })).statusCode,
    ).toBe(401);
    expect(
      (await post('/api/auth/login', { username: 'nobody', password: 'wrong password' })).statusCode,
    ).toBe(401);
    const ok = await post('/api/auth/login', { username: 'alice', password: 'correct horse' });
    expect(ok.statusCode).toBe(200);
    const c = cookieOf(ok);
    expect(ok.cookies[0]?.httpOnly).toBe(true);
    const me = await app.inject({ url: '/api/auth/me', headers: { cookie: c } });
    expect(me.json().user.username).toBe('Alice');
    await post('/api/auth/logout', {}, c);
    const after = await app.inject({ url: '/api/auth/me', headers: { cookie: c } });
    expect(after.json().user).toBeNull();
  });

  const sample = {
    set: 'T',
    cards: [
      {
        number: 'T-001',
        name: 'Spark',
        type: 'character',
        set: 'T',
        cost: 1,
        inspiration: 2,
        rarity: 'C',
        text: 'Hello',
      },
      { number: 'T-002', name: 'Glow', type: 'event', set: 'T', cost: 3, rarity: 'R' },
      { number: 'U-001', name: 'Sparkle Scene', type: 'scene', set: 'U', everyday: true },
    ],
  };

  it('only admins can import cards', async () => {
    expect((await post('/api/admin/cards/import', sample)).statusCode).toBe(401);
    expect((await post('/api/admin/cards/import', sample, userCookie)).statusCode).toBe(403);
    const r = await post('/api/admin/cards/import', sample, adminCookie);
    expect(r.json()).toEqual({ imported: 3 });
    // re-import is idempotent
    await post('/api/admin/cards/import', sample, adminCookie);
    expect((await app.inject({ url: '/api/cards' })).json().total).toBe(3);
  });

  it('searches, filters and sorts cards', async () => {
    const get = async (qs: string) => (await app.inject({ url: `/api/cards?${qs}` })).json();
    expect((await get('q=spark')).cards.map((c: { number: string }) => c.number)).toEqual(['T-001', 'U-001']);
    expect((await get('type=event')).total).toBe(1);
    expect((await get('set=T&minCost=2')).cards[0].number).toBe('T-002');
    expect((await get('sort=name&dir=desc')).cards[0].name).toBe('Sparkle Scene');
    expect((await get('limit=1&offset=1')).cards).toHaveLength(1);
    // cards without a cost sort last in both directions
    expect((await get('sort=cost&dir=desc')).cards.map((c: { number: string }) => c.number)).toEqual([
      'T-002',
      'T-001',
      'U-001',
    ]);
    expect((await get('sort=cost&dir=asc')).cards.map((c: { number: string }) => c.number)).toEqual([
      'T-001',
      'T-002',
      'U-001',
    ]);
    expect((await app.inject({ url: '/api/cards?sort=bogus' })).statusCode).toBe(400);
  });

  it('does not expose the art source URL', async () => {
    const r = (await app.inject({ url: '/api/cards?limit=1' })).json();
    expect(r.cards[0]).not.toHaveProperty('artSource');
  });

  it('treats LIKE wildcards in search literally', async () => {
    const r = (await app.inject({ url: '/api/cards?q=%25' })).json();
    expect(r.total).toBe(0);
  });
});

describe('closed signup', () => {
  it('blocks the second registration but allows the first', async () => {
    const d = await createDb('memory://');
    const a = await buildApp(d.db, { ...cfg, signup: 'closed' });
    const reg = (u: string) =>
      a.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { username: u, password: 'password123' },
      });
    expect((await reg('first')).statusCode).toBe(201);
    expect((await reg('second')).statusCode).toBe(403);
    await a.close();
    await d.close();
  });
});
