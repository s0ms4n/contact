import type { CardDef, CardType } from '@contact/engine';
import { api } from './api';

export type Card = CardDef & { copyKey: string };

/** Story cards are printed landscape (about 1.4 : 1); every other card is portrait (63 : 88). */
export const isLandscape = (c: { type: string }) => c.type === 'story';
/** How much wider than a portrait card a Story card is drawn so it stands about as tall. */
export const STORY_WIDTH = 1.25;

export const TYPE_ORDER: CardType[] = [
  'character',
  'event',
  'item',
  'scene',
  'story',
  'main_character',
  'token',
];
export const TYPE_LABEL: Record<CardType, string> = {
  character: 'Character',
  event: 'Event',
  item: 'Item',
  scene: 'Scene',
  story: 'Story',
  main_character: 'Main Character',
  token: 'Token',
};
export const SET_LABEL: Record<string, string> = {
  BP01: 'Fantasy Wonderland',
  BP02: 'Discord',
  BP03: 'Nightmare Night',
  BP04: 'Hearthwarming Eve',
  BP05: 'Princess Coronation',
  SD01: 'Friendship Begins (starters)',
  SD02: 'Starter Decks 2',
  TR01: 'Trial Deck',
  PR: 'Promos',
  TK: 'Tokens',
};
/** Lowest to highest. Tokens and promos sit below Common so a best-first list ends with them. The server uses the same order. */
export const RARITY_ORDER = ['TK', 'PR', 'C', 'U', 'R', 'RR', 'SR', 'GR', 'CR', 'ER', 'SPR', 'UR'];
/** Strip the Shining marker so "※SR" sorts and filters with "SR". */
export const baseRarity = (r?: string) => (r ?? '').replace(/^※/, '');
export const isShining = (c: Pick<Card, 'number' | 'rarity'>) =>
  c.number.startsWith('※') || (c.rarity ?? '').startsWith('※');

export type FoilTier = 0 | 1 | 2 | 3 | 4 | 5;
export const FOIL_NAME: Record<FoilTier, string> = {
  0: 'No foil',
  1: 'Sheen',
  2: 'Rainbow foil',
  3: 'Glitter foil',
  4: 'Cosmic foil',
  5: 'Prismatic foil',
};

/**
 * How dramatic a card's foil is. Plain spells, items and stories have none; every character has at least a soft
 * sheen; rarer cards add a brushed rainbow, then glitter, then a cosmic texture. Shining (※) printings step up one
 * tier, and the rarest Shining cards get the most dramatic effect of all.
 */
export function foilTier(c: Pick<Card, 'number' | 'rarity' | 'type'>): FoilTier {
  const shining = isShining(c);
  const r = baseRarity(c.rarity);
  let t: number;
  switch (c.type) {
    case 'event':
    case 'item':
    case 'story':
    case 'token':
      return shining && c.type !== 'token' ? 1 : 0;
    case 'scene':
      t = 1;
      break;
    case 'main_character':
      t = 2;
      break;
    default:
      t =
        ({ C: 1, U: 1, R: 2, RR: 2, SR: 2, PR: 2, GR: 3, CR: 4, SPR: 2, UR: 5 } as Record<string, number>)[
          r
        ] ?? 1;
  }
  if (shining) t += 1;
  return Math.min(5, t) as FoilTier;
}

/** The API sends missing values as null; the rest of the app treats "missing" as undefined. Do this once, at the edge. */
export function normalizeCard(raw: Record<string, unknown>): Card {
  return Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== null)) as unknown as Card;
}

let all: Promise<Card[]> | null = null;
/** Every card, loaded once (about 1,400 small records) so filtering and sorting are instant and local. */
export function loadCards(): Promise<Card[]> {
  all ??= (async () => {
    const out: Card[] = [];
    for (let offset = 0; ; offset += 500) {
      const r = await api<{ total: number; cards: Card[] }>(
        `/api/cards?limit=500&offset=${offset}&sort=number`,
      );
      out.push(...(r.cards as unknown as Record<string, unknown>[]).map(normalizeCard));
      if (out.length >= r.total || r.cards.length === 0) break;
    }
    return out;
  })().catch((e) => {
    all = null; // let the next attempt retry
    throw e;
  });
  return all;
}

export type SortKey = 'number' | 'name' | 'cost' | 'inspiration' | 'type' | 'set' | 'rarity' | 'owned';
export interface Filters {
  q: string;
  types: CardType[];
  sets: string[];
  rarities: string[];
  minCost: number | null;
  maxCost: number | null;
  unreleased: boolean;
  variants: boolean;
  owned: 'all' | 'owned' | 'missing';
  sort: SortKey;
  dir: 'asc' | 'desc';
}
export const defaultFilters: Filters = {
  q: '',
  types: [],
  sets: [],
  rarities: [],
  minCost: null,
  maxCost: null,
  unreleased: false,
  variants: false,
  owned: 'all',
  sort: 'number',
  dir: 'asc',
};

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '');

export function filterCards(
  cards: readonly Card[],
  f: Filters,
  have?: ReadonlyMap<string, { qty: number; foilQty: number }>,
  /** For the Owned sort: the card numbers to list first. Defaults to what `have` holds right now. */
  ownedFirst?: ReadonlySet<string>,
): Card[] {
  const q = norm(f.q.trim());
  const terms = q ? q.split(/\s+/) : [];
  const out = cards.filter((c) => {
    if (!f.unreleased && c.status && c.status !== 'released') return false;
    if (!f.variants && c.variant) return false;
    if (have && f.owned !== 'all') {
      const o = have.get(c.number);
      const n = o ? o.qty + o.foilQty : 0;
      if (f.owned === 'owned' ? n === 0 : n > 0) return false;
    }
    if (f.types.length && !f.types.includes(c.type)) return false;
    if (f.sets.length && !f.sets.includes(c.set)) return false;
    if (f.rarities.length && !f.rarities.includes(baseRarity(c.rarity))) return false;
    if (f.minCost !== null && (c.cost ?? -1) < f.minCost) return false;
    if (f.maxCost !== null && (c.cost === undefined || c.cost > f.maxCost)) return false;
    if (terms.length) {
      const hay = norm(`${c.name} ${c.number} ${c.text} ${c.keywords.join(' ')}`);
      if (!terms.every((t) => hay.includes(t))) return false;
    }
    return true;
  });
  const first =
    ownedFirst ??
    new Set([...(have ?? [])].filter(([, o]) => o.qty + o.foilQty > 0).map(([number]) => number));
  return sortCards(out, f.sort, f.dir, first);
}

const rank = (c: Card, k: SortKey, first?: ReadonlySet<string>): string | number | undefined => {
  switch (k) {
    case 'owned':
      return first?.has(c.number) ? 0 : 1; // within each group, cards stay in number order
    case 'number':
      return c.number.replace(/^※/, '');
    case 'name':
      return c.name;
    case 'cost':
      return c.cost;
    case 'inspiration':
      return c.inspiration;
    case 'type':
      return TYPE_ORDER.indexOf(c.type);
    case 'set':
      return c.set;
    case 'rarity': {
      // A Shining printing sits just above its plain rarity, so the list reads C, ※C, U, ※U ... in clean groups
      const i = RARITY_ORDER.indexOf(baseRarity(c.rarity));
      return (i < 0 ? 99 : i) + (isShining(c) ? 0.5 : 0);
    }
  }
};

/** Missing values (e.g. the cost of a Story) always sort last, whichever direction is chosen. */
export function sortCards(
  cards: Card[],
  key: SortKey,
  dir: 'asc' | 'desc',
  first?: ReadonlySet<string>,
): Card[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...cards].sort((a, b) => {
    const x = rank(a, key, first);
    const y = rank(b, key, first);
    if (x === undefined && y === undefined) return natural(a.number, b.number);
    if (x === undefined) return 1;
    if (y === undefined) return -1;
    const d =
      typeof x === 'number' && typeof y === 'number'
        ? x - y
        : String(x).localeCompare(String(y), 'en', { numeric: true });
    return d !== 0 ? d * sign : natural(a.number, b.number);
  });
}
/** Natural order of card numbers; a Shining variant follows its plain card. */
const natural = (a: string, b: string) =>
  a.replace(/^※/, '').localeCompare(b.replace(/^※/, ''), 'en', { numeric: true }) ||
  Number(a.startsWith('※')) - Number(b.startsWith('※'));

export const facets = (cards: readonly Card[]) => ({
  sets: [...new Set(cards.map((c) => c.set))].sort(),
  rarities: [...new Set(cards.map((c) => baseRarity(c.rarity)).filter(Boolean))].sort(
    (a, b) => RARITY_ORDER.indexOf(a) - RARITY_ORDER.indexOf(b),
  ),
  maxCost: Math.max(0, ...cards.map((c) => c.cost ?? 0)),
});
