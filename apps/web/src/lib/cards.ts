import type { CardDef, CardType } from '@contact/engine';
import { api } from './api';

export type Card = CardDef & { copyKey: string };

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
const RARITY_ORDER = ['C', 'U', 'R', 'RR', 'SR', 'GR', 'CR', 'ER', 'SPR', 'UR'];
/** Strip the Shining marker so "※SR" sorts and filters with "SR". */
export const baseRarity = (r?: string) => (r ?? '').replace(/^※/, '');
export const isShining = (c: Pick<Card, 'number' | 'rarity'>) =>
  c.number.startsWith('※') || (c.rarity ?? '').startsWith('※');

/** How strong the foil effect should be: Shining and top rarities shimmer most, commons barely. */
export function foilLevel(c: Pick<Card, 'number' | 'rarity'>): number {
  if (isShining(c)) return 0.9;
  const i = RARITY_ORDER.indexOf(baseRarity(c.rarity));
  return i < 0 ? 0.35 : Math.min(0.85, 0.15 + i * 0.1);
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
      out.push(...r.cards);
      if (out.length >= r.total || r.cards.length === 0) break;
    }
    return out;
  })().catch((e) => {
    all = null; // let the next attempt retry
    throw e;
  });
  return all;
}

export type SortKey = 'number' | 'name' | 'cost' | 'inspiration' | 'type' | 'set' | 'rarity';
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
  return sortCards(out, f.sort, f.dir);
}

const rank = (c: Card, k: SortKey): string | number | undefined => {
  switch (k) {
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
      const i = RARITY_ORDER.indexOf(baseRarity(c.rarity));
      return i < 0 ? 99 : i;
    }
  }
};

/** Missing values (e.g. the cost of a Story) always sort last, whichever direction is chosen. */
export function sortCards(cards: Card[], key: SortKey, dir: 'asc' | 'desc'): Card[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...cards].sort((a, b) => {
    const x = rank(a, key);
    const y = rank(b, key);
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
