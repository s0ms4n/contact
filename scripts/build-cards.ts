// Merge .cache/ponyrec (stats, keywords, stories, scenes, events, items, art) with .cache/wiki (character text)
// into data/cards/<SET>.json, validated by cardFileSchema. Usage: npx tsx scripts/build-cards.ts
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { cardFileSchema, type ParsedCard } from '@contact/shared';
import type { WikiCard } from './crawl-wiki.js';

const TYPE: Record<string, ParsedCard['type']> = {
  character: 'character',
  event: 'event',
  item: 'item',
  scene: 'scene',
  story: 'story',
  token: 'token',
  'main-character': 'main_character',
};
const STAGE: Record<string, 1 | 2 | 3 | 4> = { I: 1, II: 2, III: 3, IV: 4 };
const TRIGGER: Record<string, string> = {
  appear: 'appear',
  farewell: 'farewell',
  'pre-plan': 'preplan',
  preplan: 'preplan',
};

const read = async (p: string) => JSON.parse(await readFile(p, 'utf8'));
const clean = (s: unknown) => (typeof s === 'string' && s.trim() ? s.trim() : undefined);

/** Split ability text into effects by leading [Chip] markers, mapping known chips to engine triggers. */
function effectsFrom(text: string): ParsedCard['effects'] {
  const out: NonNullable<ParsedCard['effects']> = [];
  for (const line of text.split('\n')) {
    const chips = [...line.matchAll(/^\[([^\]]+)\]|(?<=\])\[([^\]]+)\]/g)].map((m) =>
      (m[1] ?? m[2]!).toLowerCase(),
    );
    const first = chips[0];
    if (!first) continue;
    let trigger = TRIGGER[first];
    // "[Adventure]" is always-on; "[Adventure][Tap]" is a tap ability used in the Main Phase.
    if (first === 'adventure') trigger = chips.includes('tap') ? 'activated' : 'passive';
    if (trigger) out.push({ trigger: trigger as never, text: line });
  }
  return out.length ? out : undefined;
}

const raw: any[] = [];
for (const f of (await readdir('.cache/ponyrec')).filter((f) => f.startsWith('page-')))
  raw.push(...(await read(`.cache/ponyrec/${f}`)).data);

const wiki = new Map<string, WikiCard>();
try {
  for (const f of await readdir('.cache/wiki'))
    wiki.set(f.replace(/\.json$/, ''), await read(`.cache/wiki/${f}`));
} catch {}

const report: string[] = [];
const all: ParsedCard[] = [];
const vanilla = new Set<string>();
const bySet = new Map<string, ParsedCard[]>();
for (const c of raw) {
  const type = TYPE[c.subtype];
  if (!type) {
    report.push(`skip ${c.card_number}: unknown subtype ${c.subtype}`);
    continue;
  }
  const w = wiki.get(c.card_number);
  if (w) {
    if (w.cost !== undefined && Number(w.cost) !== c.harmony_cost)
      report.push(`cost mismatch ${c.card_number}: ponyrec ${c.harmony_cost} wiki ${w.cost}`);
    if (w.inspiration !== undefined && Number(w.inspiration) !== c.inspiration)
      report.push(`inspiration mismatch ${c.card_number}: ponyrec ${c.inspiration} wiki ${w.inspiration}`);
  }
  let text = '';
  let effects: ParsedCard['effects'];
  if (type === 'character') text = clean(w?.ability) ?? '';
  else if (type === 'story') text = clean(c.story_effect) ?? '';
  else if (type === 'scene') text = clean(c.inspire_effect) ?? '';
  else text = clean(c.effect_text) ?? '';
  if (type === 'character' && text) effects = effectsFrom(text);
  if (type === 'story' && text) effects = [{ trigger: 'story', text }];
  if (type === 'scene' && text) effects = [{ trigger: 'inspire', text }];

  const card: ParsedCard = {
    number: c.card_number,
    copyKey: c.copy_key ?? c.card_number,
    name: type === 'story' && c.main_title ? `${c.main_title} – ${c.subtitle}` : c.name,
    type,
    set: c.set.set_code,
    rarity: clean(c.rarity),
    cost: c.harmony_cost ?? undefined,
    inspiration: c.inspiration ?? undefined,
    keywords: (c.keywords ?? []).map((k: any) => k.name),
    text,
    everyday: c.is_everyday ? true : undefined,
    stage: type === 'story' ? STAGE[c.story_stage] : undefined,
    storyTitle: type === 'story' ? clean(c.main_title) : undefined,
    artSource: clean(c.image_url)?.replace(/\?v=\d+$/, ''),
    status: c.release_status,
    variant: clean(c.variant_kind),
    errata: clean(c.errata_note),
    effects,
  };
  if (type === 'character' && !text && w && !w.missing) vanilla.add(c.card_number); // wiki page has no Ability row
  if (type === 'story' && !card.stage) report.push(`story without stage: ${c.card_number}`);
  all.push(card);
}

// Variants (art/Shining printings) share their base card's text.
const textByKey = new Map<string, ParsedCard>();
for (const c of all) if (c.text && !textByKey.has(c.copyKey!)) textByKey.set(c.copyKey!, c);
for (const card of all) {
  if (card.type === 'character' && !card.text) {
    const base = textByKey.get(card.copyKey!);
    if (base) {
      card.text = base.text;
      card.effects = base.effects;
    } else if (!vanilla.has(card.number) && card.status === 'released') {
      report.push(`no text: ${card.number} ${card.name}`);
    }
  }
  (bySet.get(card.set) ?? bySet.set(card.set, []).get(card.set)!).push(card);
}

await mkdir('data/cards', { recursive: true });
for (const [set, cards] of bySet) {
  cards.sort((a, b) => a.number.localeCompare(b.number, 'en', { numeric: true }));
  const file = cardFileSchema.parse({ set, cards: JSON.parse(JSON.stringify(cards)) });
  await writeFile(`data/cards/${set}.json`, JSON.stringify(file, null, 1) + '\n');
  console.log(`${set}: ${cards.length} cards`);
}
await mkdir('.cache', { recursive: true });
await writeFile('.cache/build-report.txt', report.join('\n') + '\n');
console.log(`${report.length} report lines in .cache/build-report.txt`);
