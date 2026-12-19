import { describe, expect, it } from 'vitest';
import type { DeckList } from '@contact/engine';
import type { Card } from './cards';
import {
  addCard,
  chooseStoryLine,
  storyLines,
  storyProgress,
  canAdd,
  costCurve,
  countsOf,
  emptyList,
  formatDeck,
  parseDeck,
  removeOne,
  shortfall,
  totalCards,
  typeCounts,
} from './deck';

const c = (number: string, x: Partial<Card> = {}): Card => ({
  number,
  copyKey: number,
  name: `Name ${number}`,
  type: 'character',
  set: 'BP01',
  keywords: [],
  text: '',
  status: 'released',
  cost: 2,
  ...x,
});
const cards: Card[] = [
  c('C-1'),
  c('C-1A', { copyKey: 'C-1', variant: 'art' }),
  c('C-2', { cost: 5 }),
  c('E-1', { type: 'event' }),
  c('S-1', { type: 'scene' }),
  c('S-E', { type: 'scene', everyday: true }),
  c('ST-1', { type: 'story', stage: 1, storyTitle: 'T' }),
  c('ST-2', { type: 'story', stage: 2, storyTitle: 'T' }),
  c('ST-3', { type: 'story', stage: 3, storyTitle: 'T' }),
  c('ST-4', { type: 'story', stage: 4, storyTitle: 'T' }),
  c('ST-4B', { type: 'story', stage: 4, storyTitle: 'T', variant: 'art' }),
  c('OT-1', { type: 'story', stage: 1, storyTitle: 'Other' }),
  c('OT-2', { type: 'story', stage: 2, storyTitle: 'Other' }),
  c('M-1', { type: 'main_character' }),
  c('M-2', { type: 'main_character' }),
  c('TK-1', { type: 'token' }),
];
const defs = new Map(cards.map((x) => [x.number, x]));
const get = (n: string) => defs.get(n)!;

describe('adding and removing', () => {
  it('puts each card in the zone for its type, and swaps the Main Character', () => {
    let l = emptyList();
    l = addCard(l, get('C-1'), defs);
    l = addCard(l, get('S-1'), defs);
    l = addCard(l, get('ST-1'), defs);
    l = addCard(l, get('M-1'), defs);
    l = addCard(l, get('M-2'), defs);
    expect(l).toEqual({ mainCharacter: 'M-2', main: ['C-1'], scene: ['S-1'], story: ['ST-1'] });
    expect(totalCards(l)).toBe(4);
  });
  it('refuses a fifth copy, counting every printing together, except Everyday scenes', () => {
    let l = emptyList();
    for (const n of ['C-1', 'C-1', 'C-1A', 'C-1A']) l = addCard(l, get(n), defs);
    expect(l.main).toHaveLength(4);
    const r = canAdd(l, get('C-1'), defs);
    expect(r.ok).toBe(false);
    expect(addCard(l, get('C-1A'), defs)).toBe(l);
    for (let i = 0; i < 6; i++) l = addCard(l, get('S-E'), defs);
    expect(l.scene).toHaveLength(6);
  });
  it('refuses cards beyond a full zone and tokens', () => {
    let l = emptyList();
    l = { ...l, story: ['ST-1', 'ST-2', 'ST-3', 'ST-4'] };
    expect(canAdd(l, get('ST-1'), defs)).toMatchObject({ ok: false });
    expect(canAdd(l, get('TK-1'), defs)).toMatchObject({ ok: false });
    expect(canAdd({ ...l, main: Array(50).fill('E-1') }, get('C-2'), defs)).toMatchObject({
      ok: false,
      reason: expect.stringContaining('full'),
    });
  });
  it('removes one copy at a time', () => {
    let l: DeckList = { ...emptyList(), main: ['C-1', 'C-1', 'E-1'], mainCharacter: 'M-1' };
    l = removeOne(l, 'C-1');
    expect(l.main).toEqual(['C-1', 'E-1']);
    l = removeOne(l, 'M-1');
    expect(l.mainCharacter).toBeNull();
    expect(removeOne(l, 'NOPE')).toBe(l);
  });
});

describe('collection shortfall', () => {
  it('compares by card (all printings together) and counts foils', () => {
    const l = { ...emptyList(), main: ['C-1', 'C-1', 'C-1', 'C-2'] };
    const owned = new Map([
      ['C-1', { qty: 1, foilQty: 0 }],
      ['C-1A', { qty: 0, foilQty: 1 }],
    ]);
    expect(shortfall(l, owned, cards, defs)).toEqual([
      { key: 'C-1', name: 'Name C-1', need: 3, have: 2 },
      { key: 'C-2', name: 'Name C-2', need: 1, have: 0 },
    ]);
    expect(
      shortfall(
        l,
        new Map([
          ['C-1', { qty: 3, foilQty: 0 }],
          ['C-2', { qty: 1, foilQty: 0 }],
        ]),
        cards,
        defs,
      ),
    ).toEqual([]);
  });
});

describe('stats', () => {
  it('builds a cost curve (last bucket is "or more") and type counts', () => {
    const l = { ...emptyList(), main: ['C-1', 'C-1', 'C-2', 'E-1'] };
    expect(costCurve(l, defs, 4)).toEqual([0, 0, 3, 1]);
    expect(typeCounts(l, defs)).toEqual({ character: 3, event: 1, item: 0 });
  });
  it('counts every zone', () => {
    expect(
      countsOf({ mainCharacter: 'M-1', main: ['C-1', 'C-1'], scene: ['S-1'], story: [] }).get('C-1'),
    ).toBe(2);
  });
});

describe('deck text', () => {
  it('round-trips through the text format', () => {
    const l: DeckList = {
      mainCharacter: 'M-1',
      main: ['C-1', 'C-1', 'E-1'],
      scene: ['S-1', 'S-E'],
      story: ['ST-1'],
    };
    const text = formatDeck('My deck', l, defs);
    expect(text).toContain('2 C-1 Name C-1');
    const back = parseDeck(text, defs);
    expect(back.name).toBe('My deck');
    expect(back.list).toEqual(l);
    expect(back.unknown).toEqual([]);
  });
  it('accepts headings-free lists and other quantity styles, and reports unknown cards', () => {
    const r = parseDeck('3x C-1\nE-1 x2\nM-1\nZZ-9 4\nrandom words', defs);
    expect(r.list).toEqual({
      mainCharacter: 'M-1',
      main: ['C-1', 'C-1', 'C-1', 'E-1', 'E-1'],
      scene: [],
      story: [],
    });
    expect(r.unknown).toEqual(['ZZ-9']);
    expect(r.skipped).toBe(1);
  });
  it('ignores a heading that is the wrong home for a card', () => {
    const r = parseDeck('Scene Deck\n2 C-1\n1 S-1', defs);
    expect(r.list.main).toEqual(['C-1', 'C-1']);
    expect(r.list.scene).toEqual(['S-1']);
  });
});

describe('story lines', () => {
  it('finds complete lines only, one card per stage', () => {
    const lines = storyLines(cards);
    expect(lines.map((l) => l.title)).toEqual(['T']); // "Other" lacks stages 3 and 4
    expect(lines[0]!.stages.map((x) => x.number)).toEqual(['ST-1', 'ST-2', 'ST-3', 'ST-4']); // variant ignored
  });
  it('replaces the Story cards with a whole line', () => {
    const l = chooseStoryLine({ ...emptyList(), story: ['OT-1'] }, storyLines(cards)[0]!);
    expect(l.story).toEqual(['ST-1', 'ST-2', 'ST-3', 'ST-4']);
  });
  it('keeps the four Story cards on one title and one card per stage', () => {
    let l = addCard(emptyList(), get('ST-2'), defs);
    expect(canAdd(l, get('OT-1'), defs)).toMatchObject({ ok: false, reason: expect.stringContaining('“T”') });
    expect(canAdd(l, get('ST-4B'), defs)).toEqual({ ok: true }); // a different stage of the same line is fine
    l = addCard(l, get('ST-4'), defs);
    expect(canAdd(l, get('ST-4B'), defs)).toMatchObject({
      ok: false,
      reason: expect.stringContaining('stage IV'),
    });
    expect(canAdd(l, get('ST-2'), defs)).toMatchObject({
      ok: false,
      reason: expect.stringContaining('stage II'),
    });
  });
  it('reports which stages are filled', () => {
    const p = storyProgress({ ...emptyList(), story: ['ST-3', 'ST-1'] }, defs);
    expect(p.title).toBe('T');
    expect(p.slots.map((x) => x?.number ?? null)).toEqual(['ST-1', null, 'ST-3', null]);
  });
});
