import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { MAX_BYTES, sniffImage } from './appearance.js';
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
const json = (method: 'GET' | 'POST' | 'DELETE', url: string, cookie?: string, payload?: object) =>
  app.inject({ method, url, payload, headers: cookie ? { cookie } : {} });
const upload = (kind: string, body: Buffer, type: string, cookie?: string) =>
  app.inject({
    method: 'PUT',
    url: `/api/me/appearance/${kind}`,
    payload: body,
    headers: { 'content-type': type, ...(cookie ? { cookie } : {}) },
  });

// the smallest files that start like each real format
const png = () =>
  Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 1)]);
const jpeg = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40, 2)]);
const webp = () =>
  Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(40, 3)]);

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  const d = await createDb('memory://');
  close = d.close;
  app = await buildApp(d.db, cfg);
  alice = cookieOf(
    await json('POST', '/api/auth/register', undefined, { username: 'alice', password: 'password123' }),
  );
  bob = cookieOf(
    await json('POST', '/api/auth/register', undefined, { username: 'bob', password: 'password123' }),
  );
});
afterAll(async () => {
  await app.close();
  await close();
});

describe('image sniffing', () => {
  it('knows real formats by their first bytes', () => {
    expect(sniffImage(png())).toBe('image/png');
    expect(sniffImage(jpeg())).toBe('image/jpeg');
    expect(sniffImage(webp())).toBe('image/webp');
  });
  it('refuses everything else, including SVG and HTML', () => {
    expect(
      sniffImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>')),
    ).toBeNull();
    expect(sniffImage(Buffer.from('<!doctype html><script>alert(1)</script>'))).toBeNull();
    expect(sniffImage(Buffer.from('GIF89a......................'))).toBeNull();
    expect(sniffImage(Buffer.alloc(0))).toBeNull();
    expect(sniffImage(Buffer.from([0x89, 0x50]))).toBeNull();
    expect(
      sniffImage(
        Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVE'), Buffer.alloc(20)]),
      ),
    ).toBeNull();
  });
});

describe('appearance', () => {
  it('needs a session to read or write', async () => {
    expect((await upload('mat', png(), 'image/png')).statusCode).toBe(401);
    expect((await json('GET', '/api/users/alice/appearance')).statusCode).toBe(401);
    expect((await json('GET', '/api/users/alice/appearance/mat')).statusCode).toBe(401);
    expect((await json('DELETE', '/api/me/appearance/mat')).statusCode).toBe(401);
  });

  it('stores an image, versions it on change, and serves it to other players with caching', async () => {
    expect((await json('GET', '/api/users/alice/appearance', bob)).json()).toEqual({
      mat: null,
      sleeve: null,
      scene: null,
      avatar: null,
    });
    const put = await upload('sleeve', png(), 'image/png', alice);
    expect(put.statusCode).toBe(200);
    expect(put.json()).toEqual({ kind: 'sleeve', version: 1 });
    expect((await upload('sleeve', jpeg(), 'image/jpeg', alice)).json().version).toBe(2); // replaced
    expect((await json('GET', '/api/users/alice/appearance', bob)).json()).toEqual({
      mat: null,
      sleeve: 2,
      scene: null,
      avatar: null,
    });

    const img = await json('GET', '/api/users/alice/appearance/sleeve?v=2', bob);
    expect(img.statusCode).toBe(200);
    expect(img.headers['content-type']).toBe('image/jpeg');
    expect(img.headers['x-content-type-options']).toBe('nosniff');
    expect(img.headers['cache-control']).toContain('immutable');
    expect(Buffer.compare(img.rawPayload, jpeg())).toBe(0);
    expect((await json('GET', '/api/users/alice/appearance/sleeve', bob)).headers['cache-control']).toContain(
      'no-cache',
    );
    expect((await json('GET', '/api/users/alice/appearance/mat', bob)).statusCode).toBe(404);
  });

  it('only changes your own, and removing works', async () => {
    await upload('scene', webp(), 'image/webp', bob);
    // bob's upload never touches alice's pieces
    expect((await json('GET', '/api/users/alice/appearance', bob)).json().scene).toBeNull();
    expect((await json('GET', '/api/users/bob/appearance', alice)).json().scene).toBe(1);
    expect((await json('DELETE', '/api/me/appearance/scene', bob)).statusCode).toBe(200);
    expect((await json('GET', '/api/users/bob/appearance', alice)).json().scene).toBeNull();
    expect((await json('GET', '/api/users/bob/appearance/scene', alice)).statusCode).toBe(404);
  });

  it('refuses wrong types, disguised files, oversize files and unknown kinds', async () => {
    expect((await upload('mat', Buffer.from('<svg/>'), 'image/png', alice)).statusCode).toBe(415); // claims PNG, is not
    expect((await upload('mat', png(), 'image/svg+xml', alice)).statusCode).toBe(415);
    expect((await upload('mat', Buffer.from('hello'), 'text/plain', alice)).statusCode).toBe(415);
    const big = Buffer.concat([png(), Buffer.alloc(MAX_BYTES.sleeve)]);
    expect((await upload('sleeve', big, 'image/png', alice)).statusCode).toBe(413);
    expect((await upload('mat', big, 'image/png', alice)).statusCode).toBe(200); // a mat may be larger
    expect((await upload('wallpaper', png(), 'image/png', alice)).statusCode).toBe(404);
    expect((await json('GET', '/api/users/alice/appearance/wallpaper', bob)).statusCode).toBe(404);
    const huge = Buffer.concat([png(), Buffer.alloc(2_100_000)]);
    expect([413, 400]).toContain((await upload('mat', huge, 'image/png', alice)).statusCode);
  });

  it('keeps a profile picture as one more piece, small, and visible to other players', async () => {
    expect((await upload('avatar', png(), 'image/png', alice)).json()).toEqual({
      kind: 'avatar',
      version: 1,
    });
    expect((await json('GET', '/api/users/alice/appearance', bob)).json().avatar).toBe(1);
    const img = await json('GET', '/api/users/alice/appearance/avatar?v=1', bob);
    expect(img.statusCode).toBe(200);
    expect(img.headers['content-type']).toBe('image/png');
    const big = Buffer.concat([png(), Buffer.alloc(MAX_BYTES.avatar)]);
    expect((await upload('avatar', big, 'image/png', alice)).statusCode).toBe(413);
    expect((await json('DELETE', '/api/me/appearance/avatar', alice)).statusCode).toBe(200);
    expect((await json('GET', '/api/users/alice/appearance', bob)).json().avatar).toBeNull();
  });

  it('tells signed-in people which version the server is', async () => {
    expect((await json('GET', '/api/version')).statusCode).toBe(401);
    const r = await json('GET', '/api/version', alice);
    expect(r.statusCode).toBe(200);
    expect(r.json().version).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('treats an unknown user like one with nothing set', async () => {
    expect((await json('GET', '/api/users/nobody/appearance', alice)).json()).toEqual({
      mat: null,
      sleeve: null,
      scene: null,
      avatar: null,
    });
    expect((await json('GET', '/api/users/nobody/appearance/mat', alice)).statusCode).toBe(404);
  });
});
