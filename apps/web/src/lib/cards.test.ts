import { describe, expect, it } from 'vitest';
import { defaultFilters, filterCards, foilTier, normalizeCard, sortCards, type Card } from './cards';

const c = (number: string, x: Partial<Card> = {}): Card => ({
  number,
  copyKey: number,
  name: number,
  type: 'character',
  set: 'BP01',
  keywords: [],
  text: '',
  status: 'released',
  ...x,
});
const cards: Card[] = [
  c('BP01-C2', { name: 'Apple', cost: 3, inspiration: 4, rarity: 'C', text: 'Draw 1 card.' }),
  c('BP01-C10', { name: 'Banana', cost: 1, inspiration: 2, rarity: 'SR', keywords: ['Pegasus'] }),
  c('BP01-C1', { name: 'Cherry', type: 'event', cost: 2, rarity: 'R' }),
  c('BP01-ST1', { name: 'A Story', type: 'story' }),
  c('※BP01-C2', { name: 'Apple', cost: 3, inspiration: 4, rarity: '※C', variant: 'art' }),
  c('BP02-X1', { name: 'Soon', set: 'BP02', status: 'upcoming', cost: 5 }),
];
const f = (p: Partial<typeof defaultFilters>) =>
  filterCards(cards, { ...defaultFilters, ...p }).map((x) => x.number);

describe('filterCards', () => {
  it('hides unreleased cards and variants by default, and shows them on request', () => {
    expect(f({})).toEqual(['BP01-C1', 'BP01-C2', 'BP01-C10', 'BP01-ST1']);
    expect(f({ unreleased: true })).toContain('BP02-X1');
    expect(f({ variants: true })).toContain('※BP01-C2');
  });
  it('searches name, number, text and keywords, all terms required', () => {
    expect(f({ q: 'apple' })).toEqual(['BP01-C2']);
    expect(f({ q: 'draw card' })).toEqual(['BP01-C2']);
    expect(f({ q: 'pegasus' })).toEqual(['BP01-C10']);
    expect(f({ q: 'apple banana' })).toEqual([]);
  });
  it('filters by type, rarity (Shining counts as its base rarity) and cost range', () => {
    expect(f({ types: ['event'] })).toEqual(['BP01-C1']);
    expect(f({ rarities: ['C'], variants: true })).toEqual(['BP01-C2', '※BP01-C2']);
    expect(f({ minCost: 2, maxCost: 3 })).toEqual(['BP01-C1', 'BP01-C2']);
  });
});

describe('owned filter', () => {
  const have = new Map([
    ['BP01-C2', { qty: 1, foilQty: 0 }],
    ['BP01-C1', { qty: 0, foilQty: 2 }],
    ['BP01-C10', { qty: 0, foilQty: 0 }],
  ]);
  const g = (owned: 'all' | 'owned' | 'missing') =>
    filterCards(cards, { ...defaultFilters, owned }, have).map((x) => x.number);
  it('splits the list into owned and missing, counting foils', () => {
    expect(g('owned')).toEqual(['BP01-C1', 'BP01-C2']);
    expect(g('missing')).toEqual(['BP01-C10', 'BP01-ST1']);
    expect(g('all')).toHaveLength(4);
  });
  it('ignores the filter when there is no collection to compare with', () => {
    expect(filterCards(cards, { ...defaultFilters, owned: 'owned' })).toHaveLength(4);
  });
});

describe('sortCards', () => {
  it('sorts numbers naturally (C2 before C10)', () => {
    expect(
      sortCards(cards, 'number', 'asc')
        .slice(0, 3)
        .map((x) => x.number),
    ).toEqual(['BP01-C1', 'BP01-C2', '※BP01-C2']);
  });
  it('puts cards without the value last in both directions', () => {
    for (const dir of ['asc', 'desc'] as const) {
      const s = sortCards(cards, 'cost', dir).map((x) => x.number);
      expect(s.at(-1)).toBe('BP01-ST1');
    }
    expect(sortCards(cards, 'cost', 'desc')[0]!.number).toBe('BP02-X1');
  });
  it('orders rarity by strength, not alphabet', () => {
    const r = sortCards(
      cards.filter((x) => x.rarity && !x.variant),
      'rarity',
      'asc',
    ).map((x) => x.rarity);
    expect(r).toEqual(['C', 'R', 'SR']);
  });
  it('follows the booster pull-rate order, Shining rarities in their own places', () => {
    const order = ['C', 'U', 'SPR', 'ER', 'SR', 'CR', 'GR', 'RR', '※ER', '※GR', '※SPR', '※CR', '※RR'];
    const set = [...order]
      .reverse()
      .map((r, i) =>
        c(`X-${String(i).padStart(2, '0')}`, { rarity: r, variant: r.startsWith('※') ? 'art' : undefined }),
      );
    const asc = sortCards(set, 'rarity', 'asc').map((x) => x.rarity);
    // U and SPR are equally rare, so they stay in card-number order (SPR was numbered first here) in either direction
    const swap = (l: string[]) => l.map((r) => (r === 'U' ? 'SPR' : r === 'SPR' ? 'U' : r));
    expect(asc).toEqual(swap(order));
    expect(sortCards(set, 'rarity', 'desc').map((x) => x.rarity)).toEqual([...order].reverse());
  });
});

describe('foilTier', () => {
  const t = (number: string, type: Card['type'], rarity?: string) => foilTier({ number, type, rarity });
  it('gives plain spells, items and stories no foil, and every character at least some', () => {
    expect(t('E-1', 'event', 'SPR')).toBe(0);
    expect(t('I-1', 'item', 'SPR')).toBe(0);
    expect(t('S-1', 'story', 'C')).toBe(0);
    expect(t('T-1', 'token', 'TK')).toBe(0);
    for (const r of ['C', 'U', 'SR', 'GR', 'CR', 'PR'])
      expect(t('X-1', 'character', r)).toBeGreaterThanOrEqual(1);
  });
  it('grows with rarity for characters', () => {
    const tiers = ['C', 'U', 'SR', 'GR', 'CR'].map((r) => t('X-1', 'character', r));
    expect(tiers).toEqual([...tiers].sort((a, b) => a - b));
    expect(t('X-1', 'character', 'CR')).toBeGreaterThan(t('X-1', 'character', 'C'));
  });
  it('steps Shining printings up, with the rarest the most dramatic', () => {
    expect(t('※X-1', 'character', '※CR')).toBe(5);
    expect(t('※X-1', 'character', '※CR')).toBeGreaterThan(t('X-1', 'character', 'CR'));
    expect(t('※E-1', 'event', '※SPR')).toBe(1); // a Shining spell shimmers a little: it is the foil printing
    expect(t('※S-1', 'scene', '※ER')).toBe(2);
  });
});

describe('normalizeCard', () => {
  it('turns the API\'s nulls into missing values so cost-less cards sort last and print no "null"', () => {
    const raw = (n: string, cost: number | null) => ({
      number: n,
      copyKey: n,
      name: n,
      type: 'story',
      set: 'S',
      keywords: [],
      text: '',
      status: 'released',
      cost,
      inspiration: null,
      rarity: null,
    });
    const story = normalizeCard(raw('S-1', null));
    expect(story).not.toHaveProperty('cost');
    expect(story.cost).toBeUndefined();
    const list = [story, normalizeCard(raw('S-2', 3)), normalizeCard(raw('S-3', 1))];
    for (const dir of ['asc', 'desc'] as const)
      expect(sortCards(list, 'cost', dir).at(-1)!.number).toBe('S-1');
    expect(sortCards(list, 'cost', 'desc').map((c) => c.number)).toEqual(['S-2', 'S-3', 'S-1']);
  });
});

describe('owned-first sort', () => {
  const list = ['A-1', 'A-2', 'A-3', 'A-4'].map((n) => c(n));
  const have = new Map([
    ['A-2', { qty: 1, foilQty: 0 }],
    ['A-4', { qty: 0, foilQty: 2 }],
    ['A-3', { qty: 0, foilQty: 0 }],
  ]);
  it('lists owned cards first, each group in number order, and flips with the direction', () => {
    const nums = (dir: 'asc' | 'desc') =>
      filterCards(list, { ...defaultFilters, sort: 'owned', dir }, have).map((c) => c.number);
    expect(nums('asc')).toEqual(['A-2', 'A-4', 'A-1', 'A-3']);
    expect(nums('desc')).toEqual(['A-1', 'A-3', 'A-2', 'A-4']);
  });
  it('uses the given snapshot, so a card added later keeps its place', () => {
    const snap = new Set(['A-2']);
    const grown = new Map([...have, ['A-1', { qty: 1, foilQty: 0 }]]);
    expect(filterCards(list, { ...defaultFilters, sort: 'owned' }, grown, snap).map((c) => c.number)).toEqual(
      ['A-2', 'A-1', 'A-3', 'A-4'],
    );
  });
});
