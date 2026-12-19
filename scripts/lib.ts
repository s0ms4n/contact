import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export const UA = 'ContactCardImporter/0.1 (open-source fan tool; one-off, rate-limited)';
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Fetch text politely: identifying UA, retry with backoff on 429/5xx, honors Retry-After. */
export async function politeFetch(url: string, tries = 4): Promise<string> {
  for (let i = 0; i < tries; i++) {
    const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html,application/json' } });
    if (res.ok) return res.text();
    if (res.status === 429 || res.status >= 500) {
      const wait = Number(res.headers.get('retry-after')) * 1000 || 15_000 * (i + 1);
      console.warn(`  ${res.status} for ${url}, waiting ${wait / 1000}s`);
      await sleep(wait);
      continue;
    }
    throw new Error(`${res.status} ${url}`);
  }
  throw new Error(`gave up on ${url}`);
}

/** Read an Inertia page's embedded props (Laravel apps put them in <div data-page="...">). */
export function inertiaProps(html: string): Record<string, any> {
  const m = /data-page="([^"]*)"/.exec(html);
  if (!m) throw new Error('no data-page found');
  const raw = m[1]!
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
  return JSON.parse(raw).props;
}

export async function cached<T>(
  path: string,
  make: () => Promise<T>,
): Promise<{ value: T; fromCache: boolean }> {
  try {
    return { value: JSON.parse(await readFile(path, 'utf8')) as T, fromCache: true };
  } catch {}
  const value = await make();
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(value));
  return { value, fromCache: false };
}
