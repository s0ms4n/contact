import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { asc, isNotNull } from 'drizzle-orm';
import type { Config } from './config.js';
import { schema, type Db } from './db/index.js';

const { cards } = schema;
export type ArtSize = 'thumb' | 'full';
const UA = 'Contact/0.1 (self-hosted card collection app; caches each image once)';
const MAX_BYTES = 5 * 1024 * 1024;

export interface ArtStatus {
  enabled: boolean;
  running: boolean;
  total: number;
  cached: number;
  failed: number;
  lastError?: string;
}

/** Stable, path-safe file name for a card number. */
export const artFile = (dir: string, size: ArtSize, number: string) =>
  join(dir, size, createHash('sha1').update(number).digest('hex') + '.webp');

/** PonyRec-style source: full image at .../SET/file.webp, thumbnail at .../SET/thumb/file.webp. */
export function sourceUrl(artSource: string, size: ArtSize): string {
  if (size === 'full') return artSource;
  const i = artSource.lastIndexOf('/');
  return `${artSource.slice(0, i)}/thumb/${artSource.slice(i + 1)}`;
}

const exists = (p: string) =>
  stat(p).then(
    (s) => s.size > 0,
    () => false,
  );

/**
 * Downloads every card image once into the art volume, slowly, so the source site sees a single polite
 * crawl per install instead of traffic per visitor. Resumable: files already on disk are skipped.
 */
export class ArtSync {
  private priority: string[] = [];
  private stopped = false;
  private wake: (() => void) | null = null;
  private st: ArtStatus;
  private bad = new Set<string>();

  constructor(
    private db: Db,
    private cfg: Pick<Config, 'artDir' | 'artSync' | 'artDelayMs' | 'artHosts'>,
    private fetchFn: typeof fetch = fetch,
  ) {
    this.st = { enabled: cfg.artSync === 'on', running: false, total: 0, cached: 0, failed: 0 };
  }

  status(): ArtStatus {
    return { ...this.st };
  }

  has(number: string, size: ArtSize) {
    return exists(artFile(this.cfg.artDir, size, number));
  }

  /** Ask for a card to be fetched next (e.g. someone is viewing it). Never bypasses the rate limit. */
  request(number: string) {
    if (!this.st.enabled || this.bad.has(number) || this.priority.includes(number)) return;
    this.priority.push(number);
    this.wake?.();
  }

  stop() {
    this.stopped = true;
    this.wake?.();
  }

  private allowed(url: string) {
    try {
      const u = new URL(url);
      return u.protocol === 'https:' && this.cfg.artHosts.includes(u.hostname);
    } catch {
      return false;
    }
  }

  private async download(url: string, dest: string): Promise<void> {
    const res = await this.fetchFn(url, { headers: { 'user-agent': UA }, redirect: 'manual' });
    if (res.status === 429 || res.status >= 500)
      throw Object.assign(new Error(`${res.status}`), { retry: true });
    if (!res.ok) throw new Error(`${res.status}`);
    if (!(res.headers.get('content-type') ?? '').startsWith('image/')) throw new Error('not an image');
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > MAX_BYTES) throw new Error(`bad size ${buf.length}`);
    await mkdir(join(dest, '..'), { recursive: true });
    const tmp = `${dest}.${process.pid}.tmp`;
    await writeFile(tmp, buf);
    await rename(tmp, dest);
  }

  private delay(ms: number) {
    return new Promise<void>((r) => {
      const t = setTimeout(() => ((this.wake = null), r()), ms);
      this.wake = () => (clearTimeout(t), (this.wake = null), r());
    });
  }

  /** Fetch both sizes of one card. Returns true if any network request was made. */
  private async fetchCard(number: string, artSource: string): Promise<boolean> {
    let requested = false;
    for (const size of ['thumb', 'full'] as const) {
      const dest = artFile(this.cfg.artDir, size, number);
      if (await exists(dest)) continue;
      const url = sourceUrl(artSource, size);
      if (!this.allowed(url)) throw new Error(`host not allowed: ${url}`);
      if (requested) await this.delay(this.cfg.artDelayMs);
      requested = true;
      await this.download(url, dest);
    }
    return requested;
  }

  async run(): Promise<void> {
    if (!this.st.enabled) return;
    let consecutive = 0;
    while (!this.stopped) {
      const rows = await this.db
        .select({ number: cards.number, src: cards.artSource, status: cards.status })
        .from(cards)
        .where(isNotNull(cards.artSource))
        .orderBy(asc(cards.number));
      // Released cards first, then the rest.
      rows.sort((a, b) => Number(a.status !== 'released') - Number(b.status !== 'released'));
      const byNumber = new Map(rows.map((r) => [r.number, r]));
      this.st.total = rows.length;
      let cached = 0;
      const todo: typeof rows = [];
      for (const r of rows) {
        if (
          (await exists(artFile(this.cfg.artDir, 'thumb', r.number))) &&
          (await exists(artFile(this.cfg.artDir, 'full', r.number)))
        )
          cached++;
        else if (!this.bad.has(r.number)) todo.push(r);
      }
      this.st.cached = cached;
      this.st.running = todo.length > 0 || this.priority.length > 0;

      while (!this.stopped && (todo.length || this.priority.length)) {
        const next = this.priority.shift();
        const row = next ? byNumber.get(next) : todo.shift();
        if (
          !row?.src ||
          ((await exists(artFile(this.cfg.artDir, 'full', row.number))) &&
            (await exists(artFile(this.cfg.artDir, 'thumb', row.number))))
        )
          continue;
        try {
          await this.fetchCard(row.number, row.src);
          this.st.cached++;
          consecutive = 0;
        } catch (e) {
          this.st.lastError = `${row.number}: ${(e as Error).message}`;
          if ((e as { retry?: boolean }).retry) {
            // Server is struggling or rate-limiting us: back off and try this card again later.
            consecutive++;
            todo.push(row);
            await this.delay(Math.min(15 * 60_000, 30_000 * 2 ** consecutive));
          } else {
            this.bad.add(row.number);
            this.st.failed = this.bad.size;
          }
        }
        await this.delay(this.cfg.artDelayMs);
      }
      this.st.running = false;
      // Idle until someone requests a card we lack (or new cards are imported and we are restarted).
      while (!this.stopped && !this.priority.length) await this.delay(30_000);
    }
  }
}

export async function readArt(dir: string, size: ArtSize, number: string): Promise<Buffer | null> {
  try {
    return await readFile(artFile(dir, size, number));
  } catch {
    return null;
  }
}
