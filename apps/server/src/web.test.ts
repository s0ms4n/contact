import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { registerWeb } from './web.js';

function site() {
  const dir = mkdtempSync(join(tmpdir(), 'contact-web-'));
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>Contact</title>');
  writeFileSync(join(dir, 'assets', 'app-abc123.js'), 'console.log(1)');
  writeFileSync(join(dir, 'favicon.svg'), '<svg/>');
  writeFileSync(join(dirname2(dir), 'secret.txt'), 'top secret');
  return dir;
}
const dirname2 = (d: string) => join(d, '..');

async function make() {
  const app = Fastify();
  app.get('/api/health', async () => ({ ok: true }));
  expect(registerWeb(app, site())).toBe(true);
  return app;
}

describe('serving the web app', () => {
  it('answers a malformed URL with a 400 instead of crashing', async () => {
    const app = await make();
    expect((await app.inject('/%E0%A4%A')).statusCode).toBe(400);
    expect((await app.inject('/')).statusCode).toBe(200);
  });

  it('serves files with the right type, and fingerprinted assets as immutable', async () => {
    const app = await make();
    const js = await app.inject('/assets/app-abc123.js');
    expect(js.statusCode).toBe(200);
    expect(js.headers['content-type']).toContain('javascript');
    expect(js.headers['cache-control']).toContain('immutable');
    const ico = await app.inject('/favicon.svg');
    expect(ico.headers['content-type']).toBe('image/svg+xml');
    expect(ico.headers['cache-control']).toBe('no-cache');
  });

  it('gives client-side routes the app shell, and never caches it', async () => {
    const app = await make();
    for (const url of ['/', '/decks/123', '/join/ABCDE', '/collection/some-user?x=1']) {
      const r = await app.inject(url);
      expect(r.statusCode).toBe(200);
      expect(r.body).toContain('<title>Contact</title>');
      expect(r.headers['cache-control']).toBe('no-cache');
    }
  });

  it('keeps real 404s for the API, and for missing files', async () => {
    const app = await make();
    expect((await app.inject('/api/health')).json()).toEqual({ ok: true });
    expect((await app.inject('/api/nope')).statusCode).toBe(404);
    expect((await app.inject('/api/nope')).headers['content-type']).toContain('json');
    expect((await app.inject('/assets/missing.js')).statusCode).toBe(404); // not HTML pretending to be a script
    expect((await app.inject({ method: 'POST', url: '/decks' })).statusCode).toBe(404);
  });

  it('cannot be tricked into serving files outside the folder', async () => {
    const app = await make();
    for (const url of [
      '/../secret.txt',
      '/..%2fsecret.txt',
      '/%2e%2e/secret.txt',
      '/assets/../../secret.txt',
      '//etc/passwd',
    ]) {
      const r = await app.inject(url);
      expect(r.body).not.toContain('top secret');
      expect(r.body).not.toContain('root:');
    }
  });

  it('does nothing when there is no build (development)', () => {
    expect(registerWeb(Fastify(), join(tmpdir(), 'no-such-folder-xyz'))).toBe(false);
  });
});
