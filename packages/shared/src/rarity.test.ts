import { describe, expect, it } from 'vitest';
import { rarityRank } from './rarity.js';

describe('rarityRank', () => {
  it('follows the booster pull-rate order', () => {
    const order = ['C', 'U', 'ER', 'SR', 'CR', 'GR', 'RR', '※ER', '※GR', '※SPR', '※CR', '※RR'];
    const ranks = order.map(rarityRank);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(new Set(ranks).size).toBe(order.length);
  });
  it('treats Uncommon and Sapphire Rare as equally rare', () => {
    expect(rarityRank('U')).toBe(rarityRank('SPR'));
  });
  it('puts tokens and promos at the bottom and the unknown at the top', () => {
    expect(rarityRank('TK')).toBeLessThan(rarityRank('PR'));
    expect(rarityRank('PR')).toBeLessThan(rarityRank('C'));
    expect(rarityRank(undefined)).toBeGreaterThan(rarityRank('※RR'));
    expect(rarityRank('※C')).toBe(rarityRank('C') + 0.5);
  });
});
