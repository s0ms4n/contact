import type { CardState, GameEvent, GameView } from '@contact/engine';
import { describe, expect, it } from 'vitest';
import type { Card } from './cards';
import {
  attachmentsOf,
  costOf,
  defOf,
  describeEvent,
  inspirationOf,
  other,
  sides,
  whereIs,
} from './tableModel';

const cs = (id: string, over: Partial<CardState> = {}): CardState => ({
  id,
  number: `N-${id}`,
  owner: 0,
  tapped: false,
  faceDown: false,
  mods: [],
  markers: {},
  ...over,
});
const player = (over: object = {}) => ({
  deck: [],
  sceneDeck: [],
  hand: [],
  scenes: [],
  retirement: [],
  revealed: [],
  looking: [],
  removed: [],
  adventure: [null, null, null],
  plans: [null, null, null, null],
  stories: [],
  mainCharacter: 'mc',
  stage: 0,
  ...over,
});
const view = (over: Partial<GameView> = {}) =>
  ({
    viewer: 1,
    players: [player(), player({ hand: ['h1'], adventure: ['a1', null, null], retirement: ['r1'] })],
    cards: {
      h1: cs('h1', { owner: 1 }),
      a1: cs('a1', { owner: 1 }),
      r1: cs('r1', { owner: 1 }),
      i1: cs('i1', { owner: 1, attachedTo: 'a1' }),
      mc: cs('mc', { owner: 1 }),
    },
    ...over,
  }) as unknown as GameView;
const defs = new Map<string, Card>([
  ['N-a1', { number: 'N-a1', name: 'Twilight', type: 'character', cost: 2, inspiration: 3 } as Card],
]);
const ctx = {
  who: (s: 0 | 1) => (s === 0 ? 'Ann' : 'Bo'),
  name: (id?: string) => (id === 'a1' ? 'Twilight' : undefined),
};
const ev = (e: Partial<GameEvent>) => ({ t: 'tap', p: 1, ...e }) as GameEvent;

describe('table model', () => {
  it('puts the viewer at the bottom', () => {
    const s = sides(view());
    expect(s.meId).toBe(1);
    expect(s.oppId).toBe(0);
    expect(s.me.hand).toEqual(['h1']);
    expect(other(0)).toBe(1);
  });

  it('adds modifiers to Inspiration and cost, and never lets cost go below zero', () => {
    const v = view();
    v.cards.a1!.mods = [
      { id: 'm1', inspiration: 2, until: 'turn' },
      { id: 'm2', inspiration: -1, cost: -5, until: 'permanent' },
    ];
    const d = defOf(defs, v, 'a1');
    expect(d?.name).toBe('Twilight');
    expect(inspirationOf(d, v.cards.a1)).toBe(4);
    expect(costOf(d, v.cards.a1)).toBe(0);
    expect(inspirationOf(undefined, undefined)).toBeUndefined();
    expect(defOf(defs, v, '?')).toBeUndefined();
  });

  it('finds attachments and the zone a card is in', () => {
    const v = view();
    expect(attachmentsOf(v, 'a1')).toEqual(['i1']);
    expect(whereIs(v, 'h1')).toEqual({ seat: 1, zone: 'hand' });
    expect(whereIs(v, 'a1')).toEqual({ seat: 1, zone: 'adventure' });
    expect(whereIs(v, 'r1')).toEqual({ seat: 1, zone: 'retirement' });
    expect(whereIs(v, 'i1')?.zone).toBe('attached');
    expect(whereIs(v, 'mc')?.zone).toBe('story');
    expect(whereIs(v, 'nope')).toBeNull();
  });

  it('writes log lines, hiding what the viewer may not know', () => {
    expect(describeEvent(ev({ t: 'turn', n: 3, p: 0 }), ctx)).toBe('Turn 3: Ann');
    expect(describeEvent(ev({ t: 'tap', card: 'a1', data: { tapped: true } }), ctx)).toBe(
      'Bo tapped Twilight',
    );
    expect(describeEvent(ev({ t: 'move', p: 0, from: 'deck', to: 'hand', private: true }), ctx)).toBe(
      'Ann drew a card',
    );
    expect(describeEvent(ev({ t: 'move', p: 1, from: 'deck', to: 'hand', card: 'a1' }), ctx)).toBe(
      'Bo drew Twilight',
    );
    expect(describeEvent(ev({ t: 'play', card: 'zz', cards: ['s1', 's2'] }), ctx)).toBe(
      'Bo played a card (tapped 2 Scenes)',
    );
    expect(describeEvent(ev({ t: 'roll', n: 4, data: { sides: 6 } }), ctx)).toBe('Bo rolled a d6: 4');
    expect(describeEvent(ev({ t: 'mod', card: 'a1', data: { inspiration: 2, label: 'Boost' } }), ctx)).toBe(
      'Bo gave Twilight +2 Inspiration (Boost)',
    );
    expect(describeEvent(ev({ t: 'contact', data: { totals: [5, 3], loser: 1 } }), ctx)).toBe(
      'Contact: 5 vs 3',
    );
    expect(describeEvent(ev({ t: 'over', text: 'concede' }), ctx)).toBe('Game over: concede');
  });

  it('keeps pings, arrows and resolution updates out of the log', () => {
    expect(describeEvent(ev({ t: 'ping' }), ctx)).toBeNull();
    expect(describeEvent(ev({ t: 'arrow' }), ctx)).toBeNull();
    expect(describeEvent(ev({ t: 'resolve', data: { ended: true } }), ctx)).toBeNull();
    expect(describeEvent(ev({ t: 'resolve', card: 'a1', text: 'Event' }), ctx)).toBe(
      'Bo started resolving Twilight (Event)',
    );
  });
});
