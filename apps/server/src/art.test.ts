import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { ArtSync, artFile, sourceUrl } from './art.js';
import { upsertCards } from './cards.js';
import { createDb, type Db } from './db/index.js';

const HOST = 'img.example.test';
let dir: string;
let db: Db;
let close: () => Promise<void>;
let urls: string[];
let times: number[];

const card = (number: string, art?: string) => ({
  number,
  name: number,
  type: 'character' as const,
  set: 'T',
  keywords: [],
  text: '',
  artSource: art,
});

const fakeFetch = (async (url: string | URL) => {
  const u = String(url);
  urls.push(u);
  times.push(Date.now());
  if (u.includes('MISSING')) return new Response('nope', { status: 404 });
  return new Response(new Uint8Array([82, 73, 70, 70, 1, 2, 3]), {
    status: 200,
    headers: { 'content-type': 'image/webp' },
  });
}) as typeof fetch;

const make = () =>
  new ArtSync(db, { artDir: dir, artSync: 'on', artDelayMs: 20, artHosts: [HOST] }, fakeFetch);
async function settle(s: ArtSync, ms = 3000) {
  const end = Date.now() + ms;
  void s.run();
  await new Promise((r) => setTimeout(r, 60));
  while (Date.now() < end && s.status().running) await new Promise((r) => setTimeout(r, 20));
  s.stop();
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'contact-art-'));
  const d = await createDb('memory://');
  db = d.db;
  close = d.close;
  urls = [];
  times = [];
  await upsertCards(db, [
    card('A-1', `https://${HOST}/S/A-1.webp`),
    card('A-2', `https://${HOST}/S/A-2.webp`),
    card('A-3', `https://${HOST}/S/MISSING.webp`),
    card('A-4', `https://evil.test/S/A-4.webp`),
    card('A-5'),
  ]);
});
afterEach(async () => {
  await close();
  await rm(dir, { recursive: true, force: true });
});

describe('sourceUrl', () => {
  it('derives the thumbnail path', () => {
    expect(sourceUrl('https://h/BP01/BP01-C-001.webp', 'thumb')).toBe('https://h/BP01/thumb/BP01-C-001.webp');
    expect(sourceUrl('https://h/BP01/BP01-C-001.webp', 'full')).toBe('https://h/BP01/BP01-C-001.webp');
  });
});

describe('ArtSync', () => {
  it('downloads both sizes once, skips bad hosts and 404s, and resumes without refetching', async () => {
    const s = make();
    await settle(s);
    expect(await readdir(join(dir, 'thumb'))).toHaveLength(2);
    expect(await readdir(join(dir, 'full'))).toHaveLength(2);
    expect(await s.has('A-1', 'thumb')).toBe(true);
    expect(urls.some((u) => u.includes('evil.test'))).toBe(false);
    expect(urls.filter((u) => u.includes('MISSING'))).toHaveLength(1); // 404 is not retried
    expect(s.status().failed).toBe(2); // 404 + disallowed host

    urls = [];
    const s2 = make();
    await settle(s2);
    expect(urls.filter((u) => !u.includes('MISSING') && !u.includes('evil'))).toEqual([]);
  });

  it('spaces requests by the configured delay', async () => {
    await settle(make());
    const gaps = times.slice(1).map((t, i) => t - times[i]!);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(15);
  });

  it('rejects non-image responses', async () => {
    const s = new ArtSync(
      db,
      { artDir: dir, artSync: 'on', artDelayMs: 10, artHosts: [HOST] },
      (async () =>
        new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } })) as typeof fetch,
    );
    await settle(s);
    expect(s.status().cached).toBe(0);
  });

  it('stays idle when disabled', async () => {
    const s = new ArtSync(db, { artDir: dir, artSync: 'off', artDelayMs: 10, artHosts: [HOST] }, fakeFetch);
    await s.run();
    expect(urls).toEqual([]);
  });
});

describe('art routes', () => {
  it('serves cached art with long cache headers, 404s and queues misses', async () => {
    const art = make();
    const app = await buildApp(
      db,
      {
        port: 0,
        host: '',
        databaseUrl: '',
        signup: 'open',
        secureCookies: false,
        cardDataDir: '',
        artDir: dir,
        artSync: 'on',
        artDelayMs: 20,
        artHosts: [HOST],
        webDir: '',
        tableSaveDelayMs: 20,
      },
      art,
    );
    const miss = await app.inject({ url: '/api/art/A-1' });
    expect(miss.statusCode).toBe(404);
    await settle(art);
    const hit = await app.inject({ url: '/api/art/A-1?size=full' });
    expect(hit.statusCode).toBe(200);
    expect(hit.headers['content-type']).toBe('image/webp');
    expect(hit.headers['cache-control']).toContain('immutable');
    expect((await app.inject({ url: '/api/art/NOPE' })).statusCode).toBe(404);
    expect((await app.inject({ url: '/api/art/..%2F..%2Fetc%2Fpasswd' })).statusCode).toBe(404);
    expect(artFile(dir, 'thumb', '../x')).toMatch(/[0-9a-f]{40}\.webp$/);
    await app.close();
  });
});
