import { describe, expect, it } from 'vitest';
import { cardFileSchema } from './cards.js';

describe('cardFileSchema', () => {
  it('applies defaults', () => {
    const f = cardFileSchema.parse({
      set: 'T',
      cards: [{ number: 'T-1', name: 'A', type: 'character', set: 'T' }],
    });
    expect(f.cards[0]?.keywords).toEqual([]);
    expect(f.cards[0]?.text).toBe('');
  });
  it('rejects bad types and empty files', () => {
    expect(() => cardFileSchema.parse({ set: 'T', cards: [] })).toThrow();
    expect(() =>
      cardFileSchema.parse({ set: 'T', cards: [{ number: '1', name: 'A', type: 'nope', set: 'T' }] }),
    ).toThrow();
  });
});
