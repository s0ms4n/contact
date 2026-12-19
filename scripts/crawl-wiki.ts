// One-off: for every character PonyRec links to a wiki page, fetch that article (allowed by robots.txt) and extract
// the Ability text, cost and Inspiration. Resumable via .cache/wiki/. 5 s between requests.
// Usage: npx tsx scripts/crawl-wiki.ts [limit]
import { readdir, readFile } from 'node:fs/promises';
import { cached, politeFetch, sleep } from './lib.js';

const DELAY_MS = 5000;
const limit = Number(process.argv[2] ?? Infinity);

const decode = (s: string) =>
  s
    .replace(/&#32;/g, ' ')
    .replace(/&#160;/g, ' ')
    .replace(/&#39;|&#039;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

/** Cell text with ability chips rendered as [Name] and line breaks kept. */
const cellText = (html: string) =>
  decode(
    html
      .replace(/<span class="chip[^"]*">([^<]*)<\/span>/g, '[$1]')
      .replace(/<br\s*\/?>|<\/p>|<\/li>/g, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');

function row(html: string, label: string): string | undefined {
  const m = new RegExp(`<td>${label}</td>\\s*<td>([\\s\\S]*?)</td></tr>`).exec(html);
  return m ? cellText(m[1]!) : undefined;
}

export interface WikiCard {
  url: string;
  /** The page returned 404; PonyRec's link is stale. */
  missing?: boolean;
  revision?: number;
  ability?: string;
  cost?: string;
  inspiration?: string;
}

export function parseWikiPage(url: string, html: string): WikiCard {
  return {
    url,
    revision: Number(/"wgRevisionId":(\d+)/.exec(html)?.[1]) || undefined,
    ability: row(html, 'Ability'),
    cost: row(html, 'Cost of Force of Harmony'),
    inspiration: row(html, 'Inspiration'),
  };
}

if (process.argv[1]?.endsWith('crawl-wiki.ts')) {
  const files = (await readdir('.cache/ponyrec')).filter((f) => f.startsWith('page-'));
  const todo: { number: string; url: string }[] = [];
  for (const f of files) {
    for (const c of JSON.parse(await readFile(`.cache/ponyrec/${f}`, 'utf8')).data) {
      if (c.subtype === 'character' && c.wiki_url) todo.push({ number: c.card_number, url: c.wiki_url });
    }
  }
  todo.sort((a, b) => a.number.localeCompare(b.number));
  console.log(`${todo.length} wiki pages to fetch`);
  let done = 0;
  for (const t of todo.slice(0, limit)) {
    const r = await cached(`.cache/wiki/${t.number}.json`, async () => {
      await sleep(DELAY_MS);
      try {
        return parseWikiPage(t.url, await politeFetch(t.url));
      } catch (e) {
        if (String(e).includes('Error: 404')) return { url: t.url, missing: true } as WikiCard;
        throw e;
      }
    });
    done++;
    if (!r.fromCache || done % 50 === 0)
      console.log(`${done}/${Math.min(todo.length, limit)} ${t.number}${r.fromCache ? ' (cached)' : ''}`);
  }
  console.log('done');
}
