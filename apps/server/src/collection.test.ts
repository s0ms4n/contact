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
let alice = '';
let bob = '';

const cookieOf = (res: { cookies: { name: string; value: string }[] }) =>
  res.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
const call = (method: 'GET' | 'PUT' | 'POST', url: string, cookie?: string, payload?: unknown) =>
  app.inject({ method, url, payload: payload as object, headers: cookie ? { cookie } : {} });

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  const d = await createDb('memory://');
  close = d.close;
  await seedFromDir(d.db, fileURLToPath(new URL('../../../data/cards', import.meta.url)));
  app = await buildApp(d.db, cfg);
  alice = cookieOf(
    await call('POST', '/api/auth/register', undefined, { username: 'alice', password: 'password123' }),
  );
  bob = cookieOf(
    await call('POST', '/api/auth/register', undefined, { username: 'bob', password: 'password123' }),
  );
});
afterAll(async () => {
  await app.close();
  await close();
});

describe('collection', () => {
  it('requires a session', async () => {
    expect((await call('GET', '/api/collection')).statusCode).toBe(401);
    expect((await call('PUT', '/api/collection/BP01-C01', undefined, { qty: 1 })).statusCode).toBe(401);
  });

  it('sets, updates and removes one card', async () => {
    const put = (qty: number, foilQty?: number) =>
      call('PUT', '/api/collection/BP01-C01', alice, foilQty === undefined ? { qty } : { qty, foilQty });
    expect((await put(2)).json()).toMatchObject({ number: 'BP01-C01', qty: 2, foilQty: 0 });
    expect((await put(3, 1)).statusCode).toBe(200);
    expect((await call('GET', '/api/collection', alice)).json().entries).toEqual([
      { number: 'BP01-C01', qty: 3, foilQty: 1 },
    ]);
    await put(0, 0);
    expect((await call('GET', '/api/collection', alice)).json().entries).toEqual([]);
  });

  it('rejects unknown cards and silly counts', async () => {
    expect((await call('PUT', '/api/collection/NOPE-1', alice, { qty: 1 })).statusCode).toBe(404);
    expect((await call('PUT', '/api/collection/BP01-C01', alice, { qty: -1 })).statusCode).toBe(400);
    expect((await call('PUT', '/api/collection/BP01-C01', alice, { qty: 100 })).statusCode).toBe(400);
    expect((await call('PUT', '/api/collection/BP01-C01', alice, { qty: 1.5 })).statusCode).toBe(400);
  });

  it('imports in set and add modes, merges duplicate lines, reports unknown numbers', async () => {
    const entries = [
      { number: 'BP01-C01', qty: 2 },
      { number: 'BP01-C01', qty: 1 },
      { number: 'BP01-C02', qty: 4, foilQty: 1 },
      { number: 'ZZ-99', qty: 1 },
    ];
    const r = (await call('POST', '/api/collection/import', alice, { mode: 'set', entries })).json();
    expect(r).toMatchObject({ applied: 2, unknown: ['ZZ-99'], unknownCount: 1 });
    const get = async () =>
      Object.fromEntries(
        (await call('GET', '/api/collection', alice))
          .json()
          .entries.map((e: { number: string }) => [e.number, e]),
      );
    expect((await get())['BP01-C01']).toMatchObject({ qty: 3 });
    await call('POST', '/api/collection/import', alice, {
      mode: 'add',
      entries: [{ number: 'BP01-C01', qty: 2 }],
    });
    expect((await get())['BP01-C01']).toMatchObject({ qty: 5 });
    expect((await get())['BP01-C02']).toMatchObject({ qty: 4, foilQty: 1 }); // untouched
    // add is capped, and set with zero removes
    await call('POST', '/api/collection/import', alice, {
      mode: 'add',
      entries: [{ number: 'BP01-C01', qty: 99 }],
    });
    expect((await get())['BP01-C01']).toMatchObject({ qty: 99 });
    await call('POST', '/api/collection/import', alice, {
      mode: 'set',
      entries: [{ number: 'BP01-C02', qty: 0 }],
    });
    expect((await get())['BP01-C02']).toBeUndefined();
  });

  it('keeps every user separate', async () => {
    expect((await call('GET', '/api/collection', bob)).json().entries).toEqual([]);
  });

  it('lets others view a public collection, but private ones look missing', async () => {
    const view = await call('GET', '/api/users/alice/collection', bob);
    expect(view.statusCode).toBe(200);
    expect(view.json()).toMatchObject({ username: 'alice', entries: [{ number: 'BP01-C01', qty: 99 }] });
    expect((await call('GET', '/api/users/ghost/collection', bob)).statusCode).toBe(404);
    // anyone with the link can open a public collection, signed in or not
    const anon = await call('GET', '/api/users/alice/collection');
    expect(anon.statusCode).toBe(200);
    expect(anon.json()).toMatchObject({ username: 'alice', entries: [{ number: 'BP01-C01', qty: 99 }] });
    expect((await call('GET', '/api/users/ghost/collection')).statusCode).toBe(404);

    expect((await call('PUT', '/api/me/settings', alice, { visibility: 'private' })).json()).toEqual({
      visibility: 'private',
    });
    expect((await call('GET', '/api/users/alice/collection', bob)).statusCode).toBe(404);
    expect((await call('GET', '/api/users/alice/collection')).statusCode).toBe(404); // and not signed in
    expect((await call('GET', '/api/users/alice/collection', alice)).statusCode).toBe(200); // owner still can
    expect((await call('PUT', '/api/me/settings', alice, { visibility: 'secret' })).statusCode).toBe(400);
  });
});

describe('player directory', () => {
  it('requires a session', async () => {
    expect((await call('GET', '/api/players')).statusCode).toBe(401);
  });

  it('lists other players with public collections, never yourself or private ones, and searches by name', async () => {
    const carol = cookieOf(
      await call('POST', '/api/auth/register', undefined, { username: 'carol', password: 'password123' }),
    );
    await call('PUT', '/api/me/settings', alice, { visibility: 'private' });
    const names = async (cookie: string, q = '') =>
      (
        (await call('GET', `/api/players?q=${encodeURIComponent(q)}`, cookie)).json().players as {
          username: string;
        }[]
      ).map((p) => p.username);
    expect(await names(bob)).toEqual(['carol']); // alice is private, bob is himself
    await call('PUT', '/api/me/settings', alice, { visibility: 'public' });
    expect(await names(bob)).toEqual(['alice', 'carol']);
    expect(await names(carol)).toEqual(['alice', 'bob']);
    expect(await names(bob, 'ALI')).toEqual(['alice']); // case-insensitive
    expect(await names(bob, 'zzz')).toEqual([]);
    expect(await names(bob, '%')).toEqual([]); // wildcards are taken literally
    const alicePlayer = (await call('GET', '/api/players?q=alice', bob)).json().players[0];
    expect(alicePlayer.distinct).toBeGreaterThanOrEqual(1);
    expect(alicePlayer.copies).toBeGreaterThanOrEqual(alicePlayer.distinct);
    expect((await call('GET', '/api/players?q=' + 'x'.repeat(500), bob)).statusCode).toBe(200);
  });
});
