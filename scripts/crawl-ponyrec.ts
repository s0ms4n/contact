// One-off: download PonyRec's card index (48 cards per request) into .cache/ponyrec/. Resumable.
// Usage: npx tsx scripts/crawl-ponyrec.ts
import { cached, inertiaProps, politeFetch, sleep } from './lib.js';

const BASE = 'https://ponyrec.net/cards?include_unreleased=1';
const DELAY_MS = 2000;

const first = await cached(
  '.cache/ponyrec/page-1.json',
  async () => inertiaProps(await politeFetch(BASE)).cards,
);
const last: number = first.value.last_page;
console.log(`${first.value.total} cards over ${last} pages`);
for (let p = 2; p <= last; p++) {
  const r = await cached(`.cache/ponyrec/page-${p}.json`, async () => {
    await sleep(DELAY_MS);
    return inertiaProps(await politeFetch(`${BASE}&page=${p}`)).cards;
  });
  console.log(`page ${p}/${last}${r.fromCache ? ' (cached)' : ''}`);
}
