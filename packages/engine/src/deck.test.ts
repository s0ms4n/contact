import { describe, expect, it } from 'vitest';
import { validateDeck, type DeckList } from './deck.js';
import type { CardDef } from './types.js';

const card = (number: string, type: CardDef['type'], extra: Partial<CardDef> = {}): CardDef => ({
  number,
  name: number,
  type,
  set: 'T',
  keywords: [],
  text: '',
  ...extra,
});

function fixture() {
  const cards = new Map<string, CardDef>();
  const add = (c: CardDef) => cards.set(c.number, c);
  const main: string[] = [];
  for (let i = 0; i < 13; i++) {
    add(card(`C${i}`, 'character', { cost: 1, inspiration: 2 }));
    for (let k = 0; k < (i === 12 ? 2 : 4); k++) main.push(`C${i}`);
  }
  const scene: string[] = [];
  for (let i = 0; i < 15; i++) {
    add(card(`S${i}`, 'scene'));
    scene.push(`S${i}`);
  }
  const story: string[] = [];
  for (let st = 1; st <= 4; st++) {
    add(card(`ST${st}`, 'story', { stage: st as 1 | 2 | 3 | 4, storyTitle: 'Quest' }));
    story.push(`ST${st}`);
  }
  add(card('MC', 'main_character'));
  const deck: DeckList = { mainCharacter: 'MC', main, scene, story };
  return { cards, deck };
}

const codes = (d: DeckList, c: Map<string, CardDef>) => validateDeck(d, c).map((i) => i.code);

describe('validateDeck (rule 102)', () => {
  it('accepts a legal deck', () => {
    const { cards, deck } = fixture();
    expect(deck.main).toHaveLength(50);
    expect(validateDeck(deck, cards)).toEqual([]);
  });

  it('requires 50/15/4/1', () => {
    const { cards, deck } = fixture();
    expect(codes({ ...deck, main: deck.main.slice(1) }, cards)).toContain('main-size');
    expect(codes({ ...deck, scene: deck.scene.slice(1) }, cards)).toContain('scene-size');
    expect(codes({ ...deck, story: deck.story.slice(1) }, cards)).toContain('story-size');
    expect(codes({ ...deck, mainCharacter: null }, cards)).toContain('no-main-character');
  });

  it('limits copies to 4 per card number', () => {
    const { cards, deck } = fixture();
    const main = [...deck.main.slice(0, -1), 'C0']; // C0 now has 5 copies
    expect(codes({ ...deck, main }, cards)).toContain('too-many-copies');
  });

  it('allows unlimited Everyday scenes', () => {
    const { cards, deck } = fixture();
    cards.set('S0', card('S0', 'scene', { everyday: true }));
    expect(validateDeck({ ...deck, scene: Array(15).fill('S0') }, cards)).toEqual([]);
  });

  it('rejects cards in the wrong zone and unknown cards', () => {
    const { cards, deck } = fixture();
    expect(codes({ ...deck, scene: [...deck.scene.slice(1), 'C0'] }, cards)).toContain('wrong-zone');
    expect(codes({ ...deck, scene: [...deck.scene.slice(1), 'NOPE'] }, cards)).toContain('unknown-card');
  });

  it('requires one story title and stages I to IV', () => {
    const { cards, deck } = fixture();
    cards.set('ST2', card('ST2', 'story', { stage: 2, storyTitle: 'Other' }));
    expect(codes(deck, cards)).toContain('story-title');
    cards.set('ST2', card('ST2', 'story', { stage: 3, storyTitle: 'Quest' }));
    expect(codes(deck, cards)).toContain('story-stages');
  });
});

describe('variants (102.1.1)', () => {
  it('counts art/Shining variants together toward the 4-copy limit', () => {
    const { cards, deck } = fixture();
    cards.set(
      'C0-ART',
      card('C0-ART', 'character', { copyKey: 'C0', variant: 'art', cost: 1, inspiration: 2 }),
    );
    cards.set('C0', card('C0', 'character', { copyKey: 'C0', cost: 1, inspiration: 2 }));
    // 2 plain + 3 variants of the same card = 5 copies
    const main = [
      ...deck.main.filter((n) => n !== 'C0').slice(0, 45),
      'C0',
      'C0',
      'C0-ART',
      'C0-ART',
      'C0-ART',
    ];
    expect(main).toHaveLength(50);
    expect(codes({ ...deck, main }, cards)).toContain('too-many-copies');
  });
});
