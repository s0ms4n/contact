import { describe, expect, it } from 'vitest';
import { defaultFilters, filterCards, foilLevel, sortCards, type Card } from './cards';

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
});

describe('foilLevel', () => {
  it('makes Shining and rare cards shimmer more than commons', () => {
    expect(foilLevel({ number: 'X', rarity: 'C' })).toBeLessThan(foilLevel({ number: 'X', rarity: 'SR' }));
    expect(foilLevel({ number: '※X', rarity: '※C' })).toBeGreaterThan(
      foilLevel({ number: 'X', rarity: 'SR' }),
    );
  });
});
