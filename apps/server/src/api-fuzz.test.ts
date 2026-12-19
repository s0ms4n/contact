import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { seedFromDir } from './cards.js';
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
  artSync: 'off',
  artDelayMs: 250,
  artHosts: [],
  webDir: '',
  tableSaveDelayMs: 20,
};

type App = Awaited<ReturnType<typeof buildApp>>;
let app: App;
let close: () => Promise<void>;
let user = '';
let admin = '';

const cookieOf = (res: { cookies: { name: string; value: string }[] }) =>
  res.cookies.map((c) => `${c.name}=${c.value}`).join('; ');

// a tiny seeded generator: the same junk every run, so a failure can be reproduced
let seed = 12345;
const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)]!;
const STRINGS = [
  '',
  ' ',
  'a',
  'BP01-C01',
  'x'.repeat(5000),
  '\u0000',
  '😀'.repeat(50),
  '../../etc/passwd',
  "'; DROP TABLE users; --",
  '<script>alert(1)</script>',
  '%',
  '\\',
  '{"a":1}',
  'null',
  '-1',
  '1e999',
  'NaN',
  '__proto__',
];
const NUMBERS = [0, 1, -1, 99, 100, 1e9, -1e9, 1.5, Number.MAX_SAFE_INTEGER, 2 ** 53, NaN, Infinity];
function junk(depth = 0): unknown {
  const r = rnd();
  if (depth > 3 || r < 0.35) return pick(STRINGS);
  if (r < 0.55) return pick(NUMBERS);
  if (r < 0.62) return pick([true, false, null]);
  if (r < 0.78) return Array.from({ length: Math.floor(rnd() * 5) }, () => junk(depth + 1));
  const o: Record<string, unknown> = {};
  for (let i = 0, n = Math.floor(rnd() * 5); i < n; i++)
    o[
      pick([
        'username',
        'password',
        'name',
        'list',
        'qty',
        'foilQty',
        'visibility',
        'entries',
        'mode',
        'cards',
        'set',
        'main',
        'scene',
        'story',
        'mainCharacter',
        '__proto__',
        'constructor',
        'number',
        'text',
      ])
    ] = junk(depth + 1);
  return o;
}
/** Bodies that are closer to valid, so the deeper checks run too. */
function nearlyValid(kind: string): unknown {
  const nums = ['BP01-C01', 'BP01-C02', 'BP01-C03', 'NOPE', pick(STRINGS)];
  switch (kind) {
    case 'deck':
      return {
        name: pick(['ok', '', 'x'.repeat(300), pick(STRINGS)]),
        list: {
          mainCharacter: pick([...nums, null]),
          main: Array.from({ length: Math.floor(rnd() * 60) }, () => pick(nums)),
          scene: Array.from({ length: Math.floor(rnd() * 20) }, () => pick(nums)),
          story: Array.from({ length: Math.floor(rnd() * 6) }, () => pick(nums)),
        },
      };
    case 'import':
      return {
        mode: pick(['set', 'add', 'wat']),
        entries: Array.from({ length: Math.floor(rnd() * 8) }, () => ({
          number: pick(nums),
          qty: pick(NUMBERS),
          foilQty: pick(NUMBERS),
        })),
      };
    default:
      return { qty: pick(NUMBERS), foilQty: pick(NUMBERS) };
  }
}

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  const d = await createDb('memory://');
  close = d.close;
  await seedFromDir(d.db, fileURLToPath(new URL('../../../data/cards', import.meta.url)));
  app = await buildApp(d.db, cfg);
  admin = cookieOf(
    await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'root', password: 'password123' },
    }),
  );
  user = cookieOf(
    await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'fuzzy', password: 'password123' },
    }),
  );
});
afterAll(async () => {
  await app.close();
  await close();
});

const ROUTES: {
  method: 'POST' | 'PUT' | 'DELETE' | 'GET';
  url: () => string;
  body: () => unknown;
  cookie?: 'user' | 'admin' | 'none';
}[] = [
  { method: 'POST', url: () => '/api/auth/register', body: () => junk(), cookie: 'none' },
  { method: 'POST', url: () => '/api/auth/login', body: () => junk(), cookie: 'none' },
  {
    method: 'PUT',
    url: () => `/api/collection/${encodeURIComponent(pick(['BP01-C01', 'nope', pick(STRINGS)]))}`,
    body: () => (rnd() < 0.6 ? nearlyValid('one') : junk()),
  },
  {
    method: 'POST',
    url: () => '/api/collection/import',
    body: () => (rnd() < 0.6 ? nearlyValid('import') : junk()),
  },
  { method: 'PUT', url: () => '/api/me/settings', body: () => junk() },
  { method: 'POST', url: () => '/api/decks', body: () => (rnd() < 0.6 ? nearlyValid('deck') : junk()) },
  {
    method: 'PUT',
    url: () =>
      `/api/decks/${pick(['00000000-0000-0000-0000-000000000000', 'not-a-uuid', pick(STRINGS).slice(0, 40)].map(encodeURIComponent))}`,
    body: () => (rnd() < 0.6 ? nearlyValid('deck') : junk()),
  },
  {
    method: 'DELETE',
    url: () => `/api/decks/${encodeURIComponent(pick(['not-a-uuid', pick(STRINGS).slice(0, 40)]))}`,
    body: () => undefined,
  },
  { method: 'POST', url: () => '/api/admin/cards/import', body: () => junk(), cookie: 'admin' },
  {
    method: 'GET',
    url: () =>
      `/api/cards?${pick(['limit=-1', 'limit=99999', 'offset=abc', 'q=%00', 'sort=bad', 'type=x&set=y', `q=${encodeURIComponent(pick(STRINGS))}`, 'minCost=NaN', 'owned=maybe'])}`,
    body: () => undefined,
  },
  {
    method: 'GET',
    url: () => `/api/users/${encodeURIComponent(pick(STRINGS))}/collection`,
    body: () => undefined,
  },
  {
    method: 'GET',
    url: () =>
      `/api/art/${encodeURIComponent(pick(['BP01-C01', '../x', '..%2f..%2fetc%2fpasswd', pick(STRINGS)]))}?size=${pick(['thumb', 'full', 'huge', ''])}`,
    body: () => undefined,
  },
];

describe('REST API fuzz', () => {
  it('never answers 5xx, whatever it is sent', async () => {
    const bad: string[] = [];
    for (const r of ROUTES) {
      for (let i = 0; i < 150; i++) {
        const cookie = r.cookie === 'none' ? undefined : r.cookie === 'admin' ? admin : user;
        const body = r.body();
        const url = r.url();
        const res = await app.inject({
          method: r.method,
          url,
          payload: body as object,
          headers: cookie ? { cookie } : {},
        });
        if (res.statusCode >= 500)
          bad.push(
            `${r.method} ${url} ${JSON.stringify(body)?.slice(0, 200)} -> ${res.statusCode} ${res.body.slice(0, 120)}`,
          );
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
    expect((await app.inject('/api/health')).statusCode).toBe(200); // and it is still up
  }, 120_000);

  it('rejects bodies that are not JSON, or the wrong content type, without crashing', async () => {
    for (const [type, payload] of [
      ['application/json', '{"a":'],
      ['application/json', ''],
      ['text/plain', 'hi'],
      ['application/x-www-form-urlencoded', 'a=b'],
      ['application/json', '[]'],
      ['application/json', 'null'],
      ['application/json', '"str"'],
    ] as const) {
      const r = await app.inject({
        method: 'POST',
        url: '/api/decks',
        payload,
        headers: { cookie: user, 'content-type': type },
      });
      expect(r.statusCode).toBeLessThan(500);
    }
  });

  it('keeps a user from reading or changing another user’s decks', async () => {
    const other = cookieOf(
      await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { username: 'victim', password: 'password123' },
      }),
    );
    const made = await app.inject({
      method: 'POST',
      url: '/api/decks',
      payload: { name: 'secret', list: { mainCharacter: null, main: [], scene: [], story: [] } },
      headers: { cookie: other },
    });
    const id = made.json().id as string;
    expect(
      (await app.inject({ method: 'GET', url: '/api/decks', headers: { cookie: user } }))
        .json()
        .decks.some((d: { id: string }) => d.id === id),
    ).toBe(false);
    expect(
      (
        await app.inject({
          method: 'PUT',
          url: `/api/decks/${id}`,
          payload: { name: 'hijacked', list: { mainCharacter: null, main: [], scene: [], story: [] } },
          headers: { cookie: user },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (await app.inject({ method: 'DELETE', url: `/api/decks/${id}`, headers: { cookie: user } })).statusCode,
    ).toBe(404);
    const mine = (await app.inject({ method: 'GET', url: '/api/decks', headers: { cookie: other } })).json()
      .decks;
    expect(mine.find((d: { id: string }) => d.id === id).name).toBe('secret');
  });
});
