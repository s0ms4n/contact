import {
  MAIN_DECK_SIZE,
  MAX_COPIES,
  SCENE_DECK_SIZE,
  STORY_COUNT,
  type CardType,
  type DeckList,
} from '@contact/engine';
import type { Card } from './cards';
import { ownedCount, type OwnedMap } from './collection';

export type Zone = 'mainCharacter' | 'main' | 'scene' | 'story';
export const ZONES: Zone[] = ['mainCharacter', 'main', 'scene', 'story'];
export const ZONE_LABEL: Record<Zone, string> = {
  mainCharacter: 'Main Character',
  main: 'Main Deck',
  scene: 'Scene Deck',
  story: 'Story Deck',
};
export const ZONE_LIMIT: Record<Exclude<Zone, 'mainCharacter'>, number> = {
  main: MAIN_DECK_SIZE,
  scene: SCENE_DECK_SIZE,
  story: STORY_COUNT,
};
/** Which card types each zone takes (these are the filters the builder offers). */
export const ZONE_TYPES: Record<Zone, CardType[]> = {
  mainCharacter: ['main_character'],
  main: ['character', 'event', 'item'],
  scene: ['scene'],
  story: ['story'],
};

export const ROMAN = ['', 'I', 'II', 'III', 'IV'];

export const emptyList = (): DeckList => ({ mainCharacter: null, main: [], scene: [], story: [] });

export function zoneOf(c: Pick<Card, 'type'>): Zone | null {
  switch (c.type) {
    case 'main_character':
      return 'mainCharacter';
    case 'character':
    case 'event':
    case 'item':
      return 'main';
    case 'scene':
      return 'scene';
    case 'story':
      return 'story';
    default:
      return null; // tokens are not deck cards
  }
}

/** Copies of each card number in the deck (all zones). */
export function countsOf(list: DeckList): Map<string, number> {
  const m = new Map<string, number>();
  const all = [
    ...(list.mainCharacter ? [list.mainCharacter] : []),
    ...list.main,
    ...list.scene,
    ...list.story,
  ];
  for (const n of all) m.set(n, (m.get(n) ?? 0) + 1);
  return m;
}

const zoneList = (list: DeckList, z: Exclude<Zone, 'mainCharacter'>) => list[z];

/** Copies that count toward the 4-copy limit: every printing of the same card shares one limit. */
function copiesOfKey(
  list: DeckList,
  z: Exclude<Zone, 'mainCharacter'>,
  key: string,
  defs: ReadonlyMap<string, Card>,
) {
  return zoneList(list, z).filter((n) => (defs.get(n)?.copyKey ?? n) === key).length;
}

export type AddCheck = { ok: true } | { ok: false; reason: string };

export function canAdd(list: DeckList, card: Card, defs: ReadonlyMap<string, Card>): AddCheck {
  const z = zoneOf(card);
  if (!z) return { ok: false, reason: 'Tokens are not part of a deck.' };
  if (z === 'mainCharacter')
    return list.mainCharacter === card.number
      ? { ok: false, reason: 'Already your Main Character.' }
      : { ok: true };
  if (zoneList(list, z).length >= ZONE_LIMIT[z])
    return { ok: false, reason: `The ${ZONE_LABEL[z]} is full (${ZONE_LIMIT[z]}).` };
  if (z === 'story') {
    // one Story line: a single title, each of the four stages exactly once
    const have = list.story.map((n) => defs.get(n)).filter((x): x is Card => !!x);
    const title = have[0]?.storyTitle;
    if (title && card.storyTitle !== title)
      return { ok: false, reason: `Your Story cards must all come from “${title}”.` };
    if (have.some((x) => x.stage === card.stage))
      return { ok: false, reason: `You already have stage ${ROMAN[card.stage ?? 0] ?? '?'} of this Story.` };
    return { ok: true };
  }
  if (!card.everyday && copiesOfKey(list, z, card.copyKey, defs) >= MAX_COPIES) {
    return { ok: false, reason: `At most ${MAX_COPIES} copies of ${card.name}.` };
  }
  return { ok: true };
}

/** Adds one copy to the right zone. A new Main Character replaces the old one. Returns the same list if it is not allowed. */
export function addCard(list: DeckList, card: Card, defs: ReadonlyMap<string, Card>): DeckList {
  if (!canAdd(list, card, defs).ok) return list;
  const z = zoneOf(card)!;
  if (z === 'mainCharacter') return { ...list, mainCharacter: card.number };
  return { ...list, [z]: [...list[z], card.number] };
}

/** Removes one copy of a card number (or the Main Character). */
export function removeOne(list: DeckList, number: string): DeckList {
  if (list.mainCharacter === number) return { ...list, mainCharacter: null };
  for (const z of ['main', 'scene', 'story'] as const) {
    const i = list[z].lastIndexOf(number);
    if (i >= 0) return { ...list, [z]: [...list[z].slice(0, i), ...list[z].slice(i + 1)] };
  }
  return list;
}

export function totalCards(list: DeckList) {
  return (list.mainCharacter ? 1 : 0) + list.main.length + list.scene.length + list.story.length;
}

// ---------------------------------------------------------------- collection check

/** Cards in the deck that the player does not own enough of (foil copies count). Informational: it never blocks. */
export function shortfall(
  list: DeckList,
  owned: OwnedMap,
  cards: readonly Card[],
  defs: ReadonlyMap<string, Card>,
) {
  const haveByKey = new Map<string, number>();
  for (const c of cards) {
    const n = ownedCount(owned.get(c.number));
    if (n) haveByKey.set(c.copyKey, (haveByKey.get(c.copyKey) ?? 0) + n);
  }
  const need = new Map<string, { name: string; need: number }>();
  for (const [num, k] of countsOf(list)) {
    const c = defs.get(num);
    if (!c) continue;
    const e = need.get(c.copyKey) ?? { name: c.name, need: 0 };
    e.need += k;
    need.set(c.copyKey, e);
  }
  const out: { key: string; name: string; need: number; have: number }[] = [];
  for (const [key, e] of need) {
    const have = haveByKey.get(key) ?? 0;
    if (have < e.need) out.push({ key, name: e.name, need: e.need, have });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------- stats

export function costCurve(list: DeckList, defs: ReadonlyMap<string, Card>, buckets = 8): number[] {
  const out = new Array<number>(buckets).fill(0);
  for (const n of list.main) {
    const c = defs.get(n);
    if (c?.cost === undefined) continue;
    out[Math.min(buckets - 1, c.cost)]!++;
  }
  return out;
}

export function typeCounts(list: DeckList, defs: ReadonlyMap<string, Card>) {
  const out = { character: 0, event: 0, item: 0 };
  for (const n of list.main) {
    const t = defs.get(n)?.type;
    if (t === 'character' || t === 'event' || t === 'item') out[t]++;
  }
  return out;
}

// ---------------------------------------------------------------- text lists

const HEADERS: [RegExp, Zone][] = [
  [/^main\s*character\b/i, 'mainCharacter'],
  [/^main\s*deck\b|^main\b/i, 'main'],
  [/^scene/i, 'scene'],
  [/^story/i, 'story'],
];
const NUMBER = /^※?[A-Za-z0-9]+-[A-Za-z0-9]+$/;

/** "4 BP01-C01 Twilight Sparkle" lines under zone headings; easy to read, paste and share. */
export function formatDeck(name: string, list: DeckList, defs: ReadonlyMap<string, Card>): string {
  const lines = [`# ${name}`];
  const section = (title: string, numbers: string[]) => {
    if (!numbers.length) return;
    lines.push('', title);
    const counts = new Map<string, number>();
    for (const n of numbers) counts.set(n, (counts.get(n) ?? 0) + 1);
    for (const [n, k] of counts) lines.push(`${k} ${n} ${defs.get(n)?.name ?? ''}`.trimEnd());
  };
  section('Main Character', list.mainCharacter ? [list.mainCharacter] : []);
  section('Main Deck', list.main);
  section('Scene Deck', list.scene);
  section('Story Deck', list.story);
  return lines.join('\n') + '\n';
}

/**
 * Reads a deck list. Headings are optional: cards without one go where their type belongs. Unknown card numbers are
 * reported, not dropped silently. The result may be an illegal deck; the editor shows what is wrong.
 */
export function parseDeck(text: string, defs: ReadonlyMap<string, Card>) {
  const list = emptyList();
  const unknown: string[] = [];
  let name: string | undefined;
  let skipped = 0;
  let heading: Zone | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      name ??= line.replace(/^#+\s*/, '').slice(0, 60) || undefined;
      continue;
    }
    const h = HEADERS.find(([re]) => re.test(line));
    if (h && !/\d/.test(line)) {
      heading = h[1];
      continue;
    }
    const tokens = line.split(/[\s,;\t]+/).filter(Boolean);
    const at = tokens.findIndex((t) => NUMBER.test(t.replace(/^"|"$/g, '')));
    if (at < 0) {
      skipped++;
      continue;
    }
    const number = tokens[at]!.replace(/^"|"$/g, '').replace(/^※/, '').toUpperCase();
    const qtyTok = [...tokens.slice(0, at).reverse(), tokens[at + 1] ?? ''].find((t) =>
      /^x?\d{1,3}x?$/i.test(t),
    );
    const qty = Math.min(60, qtyTok ? Number(qtyTok.replace(/\D/g, '')) : 1);
    const card = defs.get(number);
    if (!card) {
      unknown.push(number);
      continue;
    }
    const z = zoneOf(card);
    if (!z) {
      skipped++;
      continue;
    }
    // a heading wins only when it is a valid home for the card (a typo'd heading must not break the deck)
    const dest = heading && ZONE_TYPES[heading].includes(card.type) ? heading : z;
    for (let i = 0; i < qty; i++) {
      if (dest === 'mainCharacter') list.mainCharacter = card.number;
      else list[dest].push(card.number);
    }
  }
  return { name, list, unknown: [...new Set(unknown)], skipped };
}

// ---------------------------------------------------------------- story lines

export interface StoryLine {
  title: string;
  /** Stage I to IV, in order. */
  stages: [Card, Card, Card, Card];
}

/** Every complete Story line (all four stages present). Variant printings are left out: one card per stage is enough. */
export function storyLines(cards: readonly Card[]): StoryLine[] {
  const by = new Map<string, Map<number, Card>>();
  for (const c of cards) {
    if (c.type !== 'story' || !c.storyTitle || !c.stage || c.variant) continue;
    const m = by.get(c.storyTitle) ?? new Map<number, Card>();
    if (!m.has(c.stage)) m.set(c.stage, c);
    by.set(c.storyTitle, m);
  }
  const out: StoryLine[] = [];
  for (const [title, m] of by) {
    const st = [1, 2, 3, 4].map((i) => m.get(i));
    if (st.every(Boolean)) out.push({ title, stages: st as StoryLine['stages'] });
  }
  return out.sort((a, b) => a.title.localeCompare(b.title));
}

/** Replaces the Story cards with a whole line. */
export const chooseStoryLine = (list: DeckList, line: StoryLine): DeckList => ({
  ...list,
  story: line.stages.map((c) => c.number),
});

/** What the deck has of its Story: the title and a card (or nothing) for each stage. */
export function storyProgress(list: DeckList, defs: ReadonlyMap<string, Card>) {
  const have = list.story.map((n) => defs.get(n)).filter((x): x is Card => !!x);
  const slots: (Card | null)[] = [1, 2, 3, 4].map((st) => have.find((c) => c.stage === st) ?? null);
  return { title: have[0]?.storyTitle ?? null, slots };
}
