import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { seedFromDir } from './cards.js';
import { makeTemporaryPassword } from './auth.js';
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
const cookieOf = (res: { cookies: { name: string; value: string }[] }) =>
  res.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
const call = (method: 'GET' | 'PUT' | 'POST', url: string, cookie?: string, payload?: unknown) =>
  app.inject({ method, url, payload: payload as object, headers: cookie ? { cookie } : {} });
const login = (username: string, password: string) =>
  call('POST', '/api/auth/login', undefined, { username, password });

let admin = '';
let dana = '';
const PW = 'password123';

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  const d = await createDb('memory://');
  close = d.close;
  await seedFromDir(d.db, fileURLToPath(new URL('../../../data/cards', import.meta.url)));
  app = await buildApp(d.db, cfg);
  // the first account is the administrator
  admin = cookieOf(await call('POST', '/api/auth/register', undefined, { username: 'boss', password: PW }));
  dana = cookieOf(await call('POST', '/api/auth/register', undefined, { username: 'dana', password: PW }));
});
afterAll(async () => {
  await app.close();
  await close();
});

describe('temporary passwords', () => {
  it('are random, readable and long enough to be a password', () => {
    const a = makeTemporaryPassword();
    expect(a).toMatch(/^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$/);
    expect(a).not.toMatch(/[01OIl]/);
    expect(new Set(Array.from({ length: 50 }, makeTemporaryPassword)).size).toBe(50);
  });
});

describe('administrator password reset', () => {
  it('is for administrators only', async () => {
    expect((await call('GET', '/api/admin/users')).statusCode).toBe(401);
    expect((await call('GET', '/api/admin/users', dana)).statusCode).toBe(403);
    expect((await call('POST', '/api/admin/users/boss/reset-password', dana)).statusCode).toBe(403);
    expect((await call('POST', '/api/admin/users/dana/reset-password')).statusCode).toBe(401);
  });

  it('lists accounts without any password data, and searches', async () => {
    const all = await call('GET', '/api/admin/users', admin);
    expect(all.json().users.map((u: { username: string }) => u.username)).toEqual(['boss', 'dana']);
    expect(JSON.stringify(all.json())).not.toMatch(/hash|argon/i);
    expect((await call('GET', '/api/admin/users?q=AN', admin)).json().users).toHaveLength(1);
    expect((await call('GET', '/api/admin/users?q=%25', admin)).json().users).toHaveLength(0);
  });

  it('refuses unknown users and the administrator’s own account', async () => {
    expect((await call('POST', '/api/admin/users/nobody/reset-password', admin)).statusCode).toBe(404);
    expect((await call('POST', '/api/admin/users/boss/reset-password', admin)).json()).toEqual({
      error: 'use-change-password',
    });
  });

  let temp = '';
  it('gives a temporary password, ends the old sessions and the old password', async () => {
    expect((await call('GET', '/api/collection', dana)).statusCode).toBe(200);
    const r = await call('POST', '/api/admin/users/DANA/reset-password', admin); // any letter case
    expect(r.statusCode).toBe(200);
    expect(r.headers['cache-control']).toBe('no-store');
    ({ temporaryPassword: temp } = r.json());
    expect(r.json().username).toBe('dana');
    expect((await call('GET', '/api/collection', dana)).statusCode).toBe(401); // old session is gone
    expect((await login('dana', PW)).statusCode).toBe(401); // old password too
    expect((await call('GET', '/api/admin/users?q=dana', admin)).json().users[0].mustChangePassword).toBe(
      true,
    );
  });

  it('after signing in with it, the account can only choose a new password', async () => {
    const l = await login('dana', temp);
    expect(l.statusCode).toBe(200);
    expect(l.json()).toMatchObject({ username: 'dana', mustChangePassword: true });
    const c = cookieOf(l);
    expect((await call('GET', '/api/auth/me', c)).json().user.mustChangePassword).toBe(true);
    for (const url of ['/api/collection', '/api/players', '/api/me/settings', '/api/decks'])
      expect((await call('GET', url, c)).json()).toEqual({ error: 'password-change-required' });
    expect((await call('PUT', '/api/collection/BP01-C01', c, { qty: 1 })).statusCode).toBe(403);

    // wrong current password, a short one, and an unchanged one are all refused
    const change = (cur: string, next: string) =>
      call('POST', '/api/auth/change-password', c, { currentPassword: cur, newPassword: next });
    expect((await change('not-it-at-all', 'brand-new-pass')).statusCode).toBe(401);
    expect((await change(temp, 'short')).statusCode).toBe(400);
    expect((await change(temp, temp)).json()).toEqual({ error: 'same-password' });
    expect((await call('GET', '/api/collection', c)).statusCode).toBe(403); // still locked

    expect((await change(temp, 'brand-new-pass')).json()).toEqual({ ok: true });
    expect((await call('GET', '/api/collection', c)).statusCode).toBe(200); // same browser carries on
    expect((await call('GET', '/api/auth/me', c)).json().user.mustChangePassword).toBe(false);
    expect((await login('dana', temp)).statusCode).toBe(401); // the temporary one no longer works
    const again = await login('dana', 'brand-new-pass');
    expect(again.json().mustChangePassword).toBe(false);
  });

  it('the old password stays dead', async () => {
    expect((await login('dana', PW)).statusCode).toBe(401);
  });
});

describe('changing your own password', () => {
  it('needs the current password and signs out your other sessions', async () => {
    const other = cookieOf(await login('boss', PW));
    const change = (cur: string, next: string) =>
      call('POST', '/api/auth/change-password', admin, { currentPassword: cur, newPassword: next });
    expect((await change('wrong-password', 'another-pass-1')).statusCode).toBe(401);
    expect((await call('POST', '/api/auth/change-password', undefined, {})).statusCode).toBe(401);
    expect((await change(PW, 'another-pass-1')).json()).toEqual({ ok: true });
    expect((await call('GET', '/api/collection', admin)).statusCode).toBe(200); // this one stays
    expect((await call('GET', '/api/collection', other)).statusCode).toBe(401); // the other is signed out
    expect((await login('boss', PW)).statusCode).toBe(401);
    expect((await login('boss', 'another-pass-1')).statusCode).toBe(200);
  });
});
