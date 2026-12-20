import { describe, expect, it } from 'vitest';
import type { CardDef } from '../types.js';
import { apply, createGame, type Ctx, type GameDeck } from './engine.js';
import type { Action } from './actions.js';
import { EngineError, type GameState } from './state.js';
import { redactEvents, viewFor } from './view.js';

const d = (number: string, type: CardDef['type'], x: Partial<CardDef> = {}): CardDef => ({
  number,
  name: number,
  type,
  set: 'T',
  keywords: [],
  text: '',
  ...x,
});

function fixture() {
  const defs = new Map<string, CardDef>();
  const add = (c: CardDef) => defs.set(c.number, c);
  for (let i = 0; i < 12; i++) add(d(`C${i}`, 'character', { cost: 1, inspiration: 2 + (i % 3) }));
  add(d('BIG', 'character', { cost: 2, inspiration: 6 }));
  add(d('EV', 'event', { cost: 1 }));
  add(d('IT1', 'item', { cost: 1 }));
  add(d('IT2', 'item', { cost: 1 }));
  add(
    d('PRE', 'character', {
      cost: 1,
      inspiration: 1,
      effects: [{ trigger: 'preplan', text: '[Pre-plan] x' }],
    }),
  );
  add(d('TK-PRESENT', 'token', { name: "Test's Present" }));
  for (let i = 0; i < 15; i++) add(d(`S${i}`, 'scene'));
  for (let st = 1; st <= 4; st++) add(d(`ST${st}`, 'story', { stage: st as 1 | 2 | 3 | 4, storyTitle: 'Q' }));
  add(d('MC', 'main_character'));
  const main = ['EV', 'IT1', 'IT2', 'BIG'];
  for (let i = 0; i < 12; i++) main.push(`C${i}`, `C${i}`, `C${i}`);
  main.push('PRE', 'PRE', 'PRE', 'PRE');
  const deck: GameDeck = {
    mainCharacter: 'MC',
    main,
    scene: Array.from({ length: 15 }, (_, i) => `S${i}`),
    story: ['ST1', 'ST2', 'ST3', 'ST4'],
  };
  const ctx: Ctx = { defs };
  return { ctx, deck };
}

/** A started game; player 0 always goes first so tests are readable. */
function started(seed = 1) {
  const { ctx, deck } = fixture();
  let { state } = createGame(ctx, [deck, deck], seed);
  const go = (st: GameState, p: 0 | 1, a: Action) => apply(ctx, st, p, a).state;
  // whoever wins the opening roll picks player 0 to go first, so tests are readable
  state = go(state, state.opening!.chooser, { type: 'choose_first', first: 0 });
  state = go(state, 0, { type: 'keep' });
  state = go(state, 1, { type: 'keep' });
  return { ctx, state, go };
}

const err = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return (e as EngineError).code;
  }
  return null;
};
const hand = (st: GameState, p: 0 | 1, num: string) =>
  st.players[p].hand.find((id) => st.cards[id]!.number === num);

/** Put a specific card into a player's hand by pulling it from their deck (test helper). */
function give(ctx: Ctx, st: GameState, p: 0 | 1, num: string): { st: GameState; id: string } {
  const id =
    st.players[p].deck.find((x) => st.cards[x]!.number === num) ??
    st.players[p].hand.find((x) => st.cards[x]!.number === num);
  if (!id) throw new Error(`no ${num}`);
  if (st.players[p].hand.includes(id)) return { st, id };
  return { st: apply(ctx, st, p, { type: 'move', card: id, to: { zone: 'hand' } }).state, id };
}

describe('setup', () => {
  it('deals 5, lets each player keep, then places Plans and Scenes', () => {
    const { ctx, deck } = fixture();
    const { state } = createGame(ctx, [deck, deck], 7);
    expect(state.status).toBe('setup');
    expect(state.players[0].hand).toHaveLength(5);
    expect(err(() => apply(ctx, state, 0, { type: 'draw' }))).toBe('not-started');
    const o = state.opening!;
    expect(o.rolls[0]).not.toBe(o.rolls[1]); // a tie is rolled again
    expect(o.chooser).toBe(o.rolls[0] > o.rolls[1] ? 0 : 1);
    expect(err(() => apply(ctx, state, o.chooser === 0 ? 1 : 0, { type: 'choose_first', first: 0 }))).toBe(
      'not-chooser',
    );
    const decided = apply(ctx, state, o.chooser, { type: 'choose_first', first: 1 }).state;
    expect(decided.first).toBe(1);
    expect(err(() => apply(ctx, decided, o.chooser, { type: 'choose_first', first: 0 }))).toBe(
      'already-chosen',
    );
    const a = apply(ctx, decided, 0, { type: 'keep' }).state;
    expect(a.status).toBe('setup');
    const g = apply(ctx, a, 1, { type: 'keep' }).state;
    expect(g.status).toBe('playing');
    expect(g.turn.active).toBe(1); // the chosen first player
    // choosing before or after the keeps both work: the game starts once both are decided
    const late = apply(
      ctx,
      apply(ctx, apply(ctx, state, 0, { type: 'keep' }).state, 1, { type: 'keep' }).state,
      o.chooser,
      {
        type: 'choose_first',
        first: 0,
      },
    ).state;
    expect(late.status).toBe('playing');
    for (const p of [0, 1] as const) {
      expect(g.players[p].plans.every(Boolean)).toBe(true);
      // the starting Scene, plus the one added at the start of the first player's first turn (a player has two)
      expect(g.players[p].scenes).toHaveLength(p === g.first ? 2 : 1);
    }
    const first = g.first;
    expect(g.cards[g.players[first].scenes[0]!]!.faceDown).toBe(true); // first player's Scene is face-down
    expect(g.cards[g.players[first === 0 ? 1 : 0].scenes[0]!]!.faceDown).toBe(false);
    expect(g.turn).toMatchObject({ n: 1, active: first, phase: 'main' });
    expect(g.players[first].hand).toHaveLength(5); // no draw on the game's first turn
  });

  it('allows exactly one free mulligan', () => {
    const { ctx, deck } = fixture();
    const { state } = createGame(ctx, [deck, deck], 3);
    const before = [...state.players[0].hand];
    const m = apply(ctx, state, 0, { type: 'mulligan' }).state;
    expect(m.players[0].hand).toHaveLength(5);
    expect(m.players[0].hand).not.toEqual(before);
    expect(m.players[0].deck).toHaveLength(state.players[0].deck.length);
    expect(err(() => apply(ctx, m, 0, { type: 'mulligan' }))).toBe('already-ready');
  });

  it('is deterministic from the seed', () => {
    const { ctx, deck } = fixture();
    const a = createGame(ctx, [deck, deck], 42).state;
    const b = createGame(ctx, [deck, deck], 42).state;
    const c = createGame(ctx, [deck, deck], 43).state;
    expect(a).toEqual(b);
    const order = (g: GameState) => g.players[0].deck.map((id) => g.cards[id]!.number);
    expect(order(a)).toEqual(order(b));
    expect(order(a)).not.toEqual(order(c)); // ids are assigned after shuffling, so only the cards behind them differ
  });
});

describe('turn flow', () => {
  it('skips Contact on the first two turns and runs the automatic start steps', () => {
    let { ctx, state, go } = started();
    expect(state.turn.n).toBe(1);
    state = go(state, 0, { type: 'next_phase' }); // main -> end (no Contact)
    expect(state.turn.phase).toBe('end');
    state = go(state, 0, { type: 'next_phase' }); // -> player 1, turn 2
    expect(state.turn).toMatchObject({ n: 2, active: 1, phase: 'main' });
    expect(state.players[1].hand).toHaveLength(6); // second player draws
    expect(state.players[1].scenes).toHaveLength(2); // the first turn adds a Scene too (R8): setup + start of turn
    state = go(state, 1, { type: 'next_phase' });
    state = go(state, 1, { type: 'next_phase' });
    expect(state.turn).toMatchObject({ n: 3, active: 0 });
    expect(state.players[0].hand).toHaveLength(6);
    expect(state.players[0].scenes).toHaveLength(3); // setup, turn 1, turn 3
    expect(
      state.players[0].scenes.every((id) => !state.cards[id]!.faceDown || id === state.players[0].scenes[0]),
    ).toBe(true);
    expect(err(() => go(state, 1, { type: 'next_phase' }))).toBe('not-your-turn');
    void ctx;
  });

  it('untaps on your turn and expires turn/contact modifiers', () => {
    let { ctx, state, go } = started();
    const { st, id } = give(ctx, state, 0, 'C0');
    state = go(st, 0, { type: 'play', card: id });
    expect(state.cards[state.players[0].scenes[0]!]!.tapped).toBe(true);
    state = go(state, 0, { type: 'add_mod', card: id, inspiration: 3, until: 'turn' });
    state = go(state, 0, { type: 'add_mod', card: id, inspiration: 1, until: 'permanent' });
    state = go(state, 0, { type: 'next_phase' });
    expect(state.cards[id]!.mods.map((m) => m.until)).toEqual(['permanent']);
    state = go(go(state, 0, { type: 'next_phase' }), 1, { type: 'next_phase' });
    state = go(state, 1, { type: 'next_phase' });
    expect(state.cards[state.players[0].scenes[0]!]!.tapped).toBe(false);
    expect(state.cards[id]!.tapped).toBe(false);
  });

  it('loses on drawing from an empty deck', () => {
    let { state, go } = started();
    state = { ...state, players: [{ ...state.players[0], deck: [] }, state.players[1]] };
    state = go(state, 0, { type: 'draw' });
    expect(state).toMatchObject({ status: 'over', winner: 1, reason: 'deck-out' });
  });
});

describe('playing cards', () => {
  it('pays Harmony by tapping Scenes, preferring face-down ones', () => {
    let { ctx, state, go } = started();
    state = go(state, 0, { type: 'next_phase' });
    state = go(state, 0, { type: 'next_phase' });
    state = go(go(state, 1, { type: 'next_phase' }), 1, { type: 'next_phase' }); // turn 3, two Scenes
    const [a, b] = state.players[0].scenes as [string, string];
    expect(state.cards[a]!.faceDown).toBe(true); // the starting Scene
    const { st, id } = give(ctx, state, 0, 'C1');
    const r = apply(ctx, st, 0, { type: 'play', card: id });
    expect(r.state.cards[a]!.tapped).toBe(true);
    expect(r.state.cards[b]!.tapped).toBe(false);
    expect(r.state.players[0].adventure.filter(Boolean)).toEqual([id]);
  });

  it('refuses to play without enough untapped Scenes unless forced', () => {
    let { ctx, state, go } = started();
    state = go(state, 0, { type: 'tap', card: state.players[0].scenes[0]! }); // two Scenes, one of them tapped
    const { st, id } = give(ctx, state, 0, 'BIG'); // costs 2, only 1 untapped Scene
    expect(err(() => apply(ctx, st, 0, { type: 'play', card: id }))).toBe('insufficient-harmony');
    expect(apply(ctx, st, 0, { type: 'play', card: id, force: true }).state.players[0].adventure[0]).toBe(id);
    expect(apply(ctx, st, 0, { type: 'play', card: id, costOverride: 1 }).state.players[0].adventure[0]).toBe(
      id,
    );
  });

  it('uses cost modifiers on the card in hand', () => {
    let { ctx, state, go } = started();
    const { st, id } = give(ctx, state, 0, 'BIG');
    state = go(st, 0, { type: 'add_mod', card: id, cost: -1, until: 'turn' });
    expect(apply(ctx, state, 0, { type: 'play', card: id }).state.players[0].adventure[0]).toBe(id);
  });

  it('adorns one Item per character; a new Item retires the old one; leaving play cleans up', () => {
    let { ctx, state, go } = started();
    let id: string;
    ({ st: state, id } = give(ctx, state, 0, 'C2'));
    state = go(state, 0, { type: 'play', card: id, force: true });
    const ch = id;
    for (const num of ['IT1', 'IT2']) {
      ({ st: state, id } = give(ctx, state, 0, num));
      state = go(state, 0, { type: 'play', card: id, target: ch, force: true });
    }
    const items = Object.values(state.cards).filter((c) => c.attachedTo === ch);
    expect(items.map((c) => c.number)).toEqual(['IT2']);
    expect(state.players[0].retirement.map((x) => state.cards[x]!.number)).toContain('IT1');
    state = go(state, 0, { type: 'create_token', number: 'TK-PRESENT', to: ch });
    state = go(state, 0, { type: 'move', card: ch, to: { zone: 'retirement' } });
    expect(Object.values(state.cards).filter((c) => c.attachedTo === ch)).toHaveLength(0);
    expect(state.players[0].retirement.map((x) => state.cards[x]!.number)).toEqual(
      expect.arrayContaining(['IT1', 'IT2', 'C2']),
    );
  });

  it('keeps state when moving a character to another slot, and drops source mods when it leaves', () => {
    let { ctx, state, go } = started();
    let id: string;
    ({ st: state, id } = give(ctx, state, 0, 'C3'));
    state = go(state, 0, { type: 'play', card: id, slot: 0, force: true });
    ({ st: state, id: id } = { st: state, id });
    const src = id;
    let other: string;
    ({ st: state, id: other } = give(ctx, state, 0, 'C4'));
    state = go(state, 0, { type: 'play', card: other, slot: 1, force: true });
    state = go(state, 0, { type: 'add_mod', card: other, inspiration: 2, until: 'permanent', source: src });
    state = go(state, 0, { type: 'tap', card: src });
    state = go(state, 0, { type: 'move', card: src, to: { zone: 'adventure', slot: 2 } });
    expect(state.cards[src]!.tapped).toBe(true);
    expect(state.cards[other]!.mods).toHaveLength(1);
    expect(err(() => go(state, 0, { type: 'move', card: other, to: { zone: 'adventure', slot: 2 } }))).toBe(
      'slot-occupied',
    );
    state = go(state, 0, { type: 'move', card: src, to: { zone: 'retirement' } });
    expect(state.cards[other]!.mods).toHaveLength(0);
  });
});

/** Both players have a character in each of the given lanes and it is player 0's Contact phase. */
function contactReady(lanes: { mine?: [number, string]; theirs?: [number, string] }[]) {
  const { ctx, state: s0, go } = started();
  let state = s0;
  state = go(state, 0, { type: 'next_phase' });
  state = go(state, 0, { type: 'next_phase' });
  state = go(go(state, 1, { type: 'next_phase' }), 1, { type: 'next_phase' }); // turn 3
  lanes.forEach((l, lane) => {
    for (const [who, spec] of [
      [0, l.mine],
      [1, l.theirs],
    ] as const) {
      if (!spec) continue;
      const { st, id } = give(ctx, state, who, spec[1]);
      state = apply(ctx, st, who, { type: 'play', card: id, slot: lane, force: true }).state;
    }
  });
  state = go(state, 0, { type: 'next_phase' });
  expect(state.turn.phase).toBe('contact');
  // the opponent's window to flip Scenes first (most of these tests are not about it)
  if (state.contactWindow) state = go(state, 1, { type: 'ready_contact' });
  return { ctx, state, go };
}
const inLane = (st: GameState, p: 0 | 1, lane: number) => st.players[p].adventure[lane]!;

describe('the opponent window at the start of Contact', () => {
  it('holds every lane until the opponent is ready, and lets them flip Scenes meanwhile', () => {
    const { ctx, state: ready, go } = contactReady([{ mine: [0, 'C0'], theirs: [0, 'C0'] }]);
    // rebuild the moment Contact began: window open again
    const open = { ...ready, contactWindow: true };
    expect(err(() => apply(ctx, open, 0, { type: 'resolve_lane', lane: 0 }))).toBe('contact-window');
    expect(err(() => apply(ctx, open, 0, { type: 'intervene', lane: 0 }))).toBe('contact-window');
    expect(err(() => apply(ctx, open, 0, { type: 'ready_contact' }))).toBe('not-opponent');
    const scene = open.players[1].scenes.find((id) => !open.cards[id]!.faceDown)!;
    const boosted = go(open, 1, { type: 'boost', scene, target: inLane(open, 1, 0), amount: 2 });
    const closed = go(boosted, 1, { type: 'ready_contact' });
    expect(closed.contactWindow).toBe(false);
    const r = apply(ctx, closed, 0, { type: 'resolve_lane', lane: 0 });
    expect(r.events.find((e) => e.t === 'contact')?.data).toMatchObject({ totals: [2, 4], loser: 'mine' });
    expect(err(() => apply(ctx, closed, 1, { type: 'ready_contact' }))).toBe('no-window');
  });

  it('opens when Contact begins, unless the opponent has no Scene face up', () => {
    const { ctx, state, go } = started();
    let s = state;
    s = go(s, 0, { type: 'next_phase' });
    s = go(s, 0, { type: 'next_phase' });
    s = go(go(s, 1, { type: 'next_phase' }), 1, { type: 'next_phase' }); // turn 3
    const flat = structuredClone(s);
    for (const id of flat.players[1].scenes) flat.cards[id]!.faceDown = true;
    expect(go(flat, 0, { type: 'next_phase' }).contactWindow).toBe(false);
    expect(go(s, 0, { type: 'next_phase' }).contactWindow).toBe(true);
  });
});

describe('showing cards from your hand', () => {
  it('shows chosen cards or the whole hand to the opponent, until they leave the hand', () => {
    const { ctx, state, go } = started();
    const hand = state.players[0].hand;
    const one = go(state, 0, { type: 'reveal_hand', cards: [hand[0]!] });
    expect(viewFor(one, 1).players[0].hand[0]).toBe(hand[0]);
    expect(viewFor(one, 1).players[0].hand[1]).toBe('?');
    expect(viewFor(one, 1).cards[hand[0]!]).toBeDefined();
    expect(viewFor(one, 1).cards[hand[1]!]).toBeUndefined();
    const all = go(state, 0, { type: 'reveal_hand' });
    expect(viewFor(all, 1).players[0].hand).toEqual(hand);
    // the opponent can point at a shown card, but not at a hidden one
    expect(err(() => apply(ctx, all, 1, { type: 'ping', card: hand[0]! }))).toBeNull();
    expect(err(() => apply(ctx, one, 1, { type: 'ping', card: hand[1]! }))).toBe('hidden-card');
    // hiding again, and a card that is played stops being shown
    const hid = go(all, 0, { type: 'reveal_hand', hide: true });
    expect(viewFor(hid, 1).players[0].hand.every((x) => x === '?')).toBe(true);
    const gone = go(one, 0, { type: 'move', card: hand[0]!, to: { zone: 'retirement' } });
    expect(gone.shown).toEqual([]);
    expect(err(() => apply(ctx, state, 0, { type: 'reveal_hand', cards: [state.players[1].hand[0]!] }))).toBe(
      'not-in-hand',
    );
  });
});

describe('Inspiration counters', () => {
  it('add to (or take from) a card Inspiration in Contact, can go negative, and go when the card leaves', () => {
    const { ctx, state, go } = contactReady([{ mine: [0, 'C0'], theirs: [0, 'C0'] }]);
    const [m, t] = [inLane(state, 0, 0), inLane(state, 1, 0)];
    let s = go(state, 0, { type: 'marker', card: m, key: 'inspiration', delta: 2 });
    s = go(s, 1, { type: 'marker', card: t, key: 'inspiration', delta: -1 });
    expect(s.cards[m]!.markers.inspiration).toBe(2);
    const r = apply(ctx, s, 0, { type: 'resolve_lane', lane: 0 });
    expect(r.events.find((e) => e.t === 'contact')?.data).toMatchObject({ totals: [4, 1], loser: 'theirs' });
    const back = go(s, 0, { type: 'marker', card: m, key: 'inspiration', delta: -2 });
    expect(back.cards[m]!.markers.inspiration).toBeUndefined();
    // plain counters still stop at nothing
    const plain = go(state, 0, { type: 'marker', card: m, key: 'counter', delta: -3 });
    expect(plain.cards[m]!.markers.counter).toBeUndefined();
    const gone = go(s, 0, { type: 'move', card: m, to: { zone: 'hand' } });
    expect(gone.cards[m]!.markers.inspiration).toBeUndefined();
  });
});

describe('Contact', () => {
  it('higher Inspiration wins and the loser retires', () => {
    const { ctx, state, go } = contactReady([{ mine: [0, 'BIG'], theirs: [0, 'C0'] }]);
    const [m, t] = [inLane(state, 0, 0), inLane(state, 1, 0)];
    const r = apply(ctx, state, 0, { type: 'resolve_lane', lane: 0 });
    expect(r.events.find((e) => e.t === 'contact')?.data).toMatchObject({ totals: [6, 2], loser: 'theirs' });
    expect(r.state.players[1].retirement).toContain(t);
    expect(r.state.players[0].adventure[0]).toBe(m);
    void go;
  });

  it('a tie retires both, and a boost can break it', () => {
    const { ctx, state, go } = contactReady([{ mine: [0, 'C0'], theirs: [0, 'C0'] }]);
    const tie = apply(ctx, state, 0, { type: 'resolve_lane', lane: 0 }).state;
    expect(tie.players[0].adventure[0]).toBeNull();
    expect(tie.players[1].adventure[0]).toBeNull();

    const scene = state.players[0].scenes[1]!;
    const boosted = go(state, 0, { type: 'boost', scene, target: inLane(state, 0, 0), amount: 1 });
    expect(boosted.cards[scene]!.faceDown).toBe(true);
    const win = apply(ctx, boosted, 0, { type: 'resolve_lane', lane: 0 });
    expect(win.events.find((e) => e.t === 'contact')?.data).toMatchObject({
      totals: [3, 2],
      loser: 'theirs',
    });
    // the boost lasts only until Contact ends
    const end = go(win.state, 0, { type: 'next_phase' });
    expect(end.cards[inLane(end, 0, 0)]!.mods).toHaveLength(0);
  });

  it('an open lane needs Promote or Intervene, never resolve_lane', () => {
    const { ctx, state } = contactReady([{ mine: [0, 'C0'] }]);
    expect(err(() => apply(ctx, state, 0, { type: 'resolve_lane', lane: 0 }))).toBe('choose-action');
    expect(err(() => apply(ctx, state, 0, { type: 'resolve_lane', lane: 5 }))).toBe('bad-lane');
  });

  it('Promote is blocked by a Plan on the next stage; Intervene takes the lowest Plan', () => {
    let { ctx, state, go } = contactReady([{ mine: [0, 'C0'] }, { mine: [0, 'C1'] }, { mine: [0, 'C2'] }]);
    expect(err(() => go(state, 0, { type: 'promote', lane: 0 }))).toBe('promote-blocked');
    const foePlans = state.players[1].plans.map((x) => x!);
    const r = apply(ctx, state, 0, { type: 'intervene', lane: 0 });
    expect(r.state.players[1].plans[0]).toBeNull();
    expect(r.state.players[1].revealed).toEqual([foePlans[0]]);
    expect(r.events.find((e) => e.t === 'intervene')).toMatchObject({ card: foePlans[0], n: 1 });
    state = r.state;
    state = go(state, 0, { type: 'promote', lane: 1 });
    expect(state.players[0].stage).toBe(1);
    expect(state.lanesDone).toEqual([true, true, false]);
    // stage II is still blocked by the opponent's second Plan
    expect(err(() => go(state, 0, { type: 'promote', lane: 2 }))).toBe('promote-blocked');
    expect(go(state, 0, { type: 'promote', lane: 2, force: true }).players[0].stage).toBe(2);
  });

  it('reaching Stage IV wins the game', () => {
    let { ctx, state, go } = contactReady([{ mine: [0, 'C0'] }]);
    state.players[1].plans = [null, null, null, null];
    for (let i = 0; i < 4; i++) state = go(state, 0, { type: 'promote', lane: 0 });
    expect(state).toMatchObject({ status: 'over', winner: 0, reason: 'story-complete' });
    expect(err(() => apply(ctx, state, 0, { type: 'draw' }))).toBe('game-over');
  });

  it('a contested lane cannot Promote or Intervene', () => {
    const { ctx, state } = contactReady([{ mine: [0, 'C0'], theirs: [0, 'C1'] }]);
    expect(err(() => apply(ctx, state, 0, { type: 'promote', lane: 0 }))).toBe('lane-contested');
    expect(err(() => apply(ctx, state, 0, { type: 'intervene', lane: 0 }))).toBe('lane-contested');
  });

  it('warns when lanes are resolved out of order', () => {
    const { ctx, state } = contactReady([
      { mine: [0, 'C0'], theirs: [0, 'C1'] },
      { mine: [0, 'C0'], theirs: [0, 'C1'] },
    ]);
    expect(apply(ctx, state, 0, { type: 'resolve_lane', lane: 1 }).warnings.map((w) => w.code)).toContain(
      'lane-order',
    );
  });
});

describe('table actions and permissions', () => {
  it('reveal_top is public, look_top is private, and cards move on from there', () => {
    let { ctx, state, go } = started();
    const top3 = state.players[0].deck.slice(0, 3);
    const rv = apply(ctx, state, 0, { type: 'reveal_top', n: 3 });
    expect(rv.state.players[0].revealed).toEqual(top3);
    expect(rv.events[0]).toMatchObject({ t: 'reveal', cards: top3 });
    state = go(state, 0, { type: 'look_top', n: 2 });
    expect(state.players[0].looking).toHaveLength(2);
    const id = state.players[0].looking[0]!;
    state = go(state, 0, { type: 'move', card: id, to: { zone: 'deck', pos: 'bottom' } });
    expect(state.players[0].deck.at(-1)).toBe(id);
    void ctx;
  });

  it('only touches your own cards, except decorations and retiring an opposing character', () => {
    let { ctx, state, go } = started();
    const theirs = state.players[1].hand[0]!;
    // their hand is hidden from you, so you cannot name it at all
    expect(err(() => go(state, 0, { type: 'move', card: theirs, to: { zone: 'retirement' } }))).toBe(
      'hidden-card',
    );
    expect(err(() => go(state, 0, { type: 'tap', card: theirs }))).toBe('hidden-card');
    let id: string;
    ({ st: state, id } = give(ctx, state, 1, 'C5'));
    state = go(state, 1, { type: 'play', card: id, force: true });
    state = go(state, 0, { type: 'add_mod', card: id, inspiration: -3, until: 'turn', label: 'Effect' });
    expect(state.cards[id]!.mods).toHaveLength(1);
    // an effect that retires their character is a targeted effect: they retire it themselves
    expect(err(() => go(state, 0, { type: 'move', card: id, to: { zone: 'retirement' } }))).toBe('not-yours');
    state = go(state, 0, { type: 'arrow', from: state.players[0].mainCharacter, to: id, text: 'Retire' });
    state = go(state, 1, { type: 'move', card: id, to: { zone: 'retirement' } });
    expect(state.players[1].retirement).toContain(id);
  });

  it('tokens vanish when moved anywhere but their character', () => {
    let { ctx, state, go } = started();
    let id: string;
    ({ st: state, id } = give(ctx, state, 0, 'C6'));
    state = go(state, 0, { type: 'play', card: id, force: true });
    state = go(state, 0, { type: 'create_token', number: 'TK-PRESENT', to: id });
    const tok = Object.values(state.cards).find((c) => c.attachedTo === id)!.id;
    state = go(state, 0, { type: 'move', card: tok, to: { zone: 'hand' } });
    expect(state.players[0].removed).toContain(tok);
    expect(state.players[0].hand).not.toContain(tok);
  });

  it('roll and coin are deterministic given the state', () => {
    const { ctx, state } = started(9);
    const a = apply(ctx, state, 0, { type: 'roll', sides: 20 }).events[0]!.n;
    const b = apply(ctx, state, 0, { type: 'roll', sides: 20 }).events[0]!.n;
    expect(a).toBe(b);
    expect(a).toBeGreaterThanOrEqual(1);
    expect(a).toBeLessThanOrEqual(20);
  });
});

describe('what each player can see', () => {
  it("hides decks, the opponent's hand and everyone's Plans, and keeps their identities out of `cards`", () => {
    const { state } = started();
    const v = viewFor(state, 0);
    expect(v.players[0].hand).toEqual(state.players[0].hand);
    expect(v.players[1].hand.every((x) => x === '?')).toBe(true);
    expect(v.players[1].hand).toHaveLength(state.players[1].hand.length);
    expect(v.players[0].deck.every((x) => x === '?')).toBe(true);
    expect(v.players[0].plans.every((x) => x === '?')).toBe(true); // not even your own
    for (const id of [
      ...state.players[1].hand,
      ...state.players[0].deck,
      ...state.players[0].plans.filter(Boolean),
    ]) {
      expect(v.cards[id as string]).toBeUndefined();
    }
    expect('rng' in v).toBe(false);
    expect(JSON.stringify(v)).not.toContain(state.cards[state.players[1].hand[0]!]!.id + '"');
  });

  it('redacts events that move cards into hidden zones, and private looks', () => {
    const { ctx, state } = started();
    const r = apply(ctx, state, 0, { type: 'draw' });
    const seenByOpponent = redactEvents(r.events, 1)[0]!;
    expect(seenByOpponent.card).toBeUndefined();
    expect(redactEvents(r.events, 0)[0]!.card).toBeDefined();
    const look = apply(ctx, state, 0, { type: 'look_top', n: 2 });
    const lv = redactEvents(look.events, 1)[0]!;
    expect(lv.cards).toBeUndefined();
    expect(lv.n).toBe(2);
  });
});

describe('resolution zone', () => {
  it('shows a card and its targets without moving the card, and reveals only that card', () => {
    let { ctx, state, go } = started();
    let id: string;
    ({ st: state, id } = give(ctx, state, 0, 'C0'));
    const foeChar = (() => {
      const g = give(ctx, state, 1, 'C1');
      state = apply(ctx, g.st, 1, { type: 'play', card: g.id, force: true }).state;
      return g.id;
    })();
    state = go(state, 0, { type: 'resolve_start', card: id, label: 'Spell', targets: [foeChar] });
    expect(state.resolving).toHaveLength(1);
    expect(state.resolving[0]).toMatchObject({ card: id, by: 0, label: 'Spell', targets: [foeChar] });
    expect(state.players[0].hand).toContain(id); // not moved

    const v = viewFor(state, 1);
    expect(v.resolving[0]!.card).toBe(id);
    expect(v.cards[id]!.number).toBe('C0'); // the shown card is visible to the opponent
    expect(v.players[0].hand.every((x) => x === '?')).toBe(true); // the rest of the hand is not
    const other = state.players[0].hand.find((x) => x !== id)!;
    expect(v.cards[other]).toBeUndefined();
    // ending it hides the card again (it is still in the hand)
    const first = state.resolving[0]!.id;
    state = go(state, 0, { type: 'resolve_end', entry: first });
    expect(state.resolving).toHaveLength(0);
    expect(viewFor(state, 1).cards[id]).toBeUndefined();
  });

  it('only allows targets both players can see', () => {
    let { ctx, state, go } = started();
    const { st, id } = give(ctx, state, 0, 'C0');
    state = st;
    const oppHand = state.players[1].hand[0]!;
    const oppPlan = state.players[1].plans[0]!;
    const myPlan = state.players[0].plans[0]!;
    const oppDeck = state.players[1].deck[0]!;
    // an opponent's hidden cards cannot be named; your own Plan is yours but still not a legal target
    for (const t of [oppHand, oppPlan, oppDeck]) {
      expect(err(() => go(state, 0, { type: 'resolve_start', card: id, targets: [t] }))).toBe('hidden-card');
    }
    expect(err(() => go(state, 0, { type: 'resolve_start', card: id, targets: [myPlan] }))).toBe(
      'bad-target',
    );
    expect(err(() => go(state, 0, { type: 'resolve_start', card: id, targets: ['nope'] }))).toBe(
      'bad-target',
    );
    // cards in public zones are fine, on either side; so is your own hand
    expect(
      go(state, 0, {
        type: 'resolve_start',
        card: id,
        targets: [state.players[1].mainCharacter, state.players[0].hand[0]!],
      }).resolving,
    ).toHaveLength(1);
  });

  it('can only be started, changed and ended by the card owner', () => {
    let { ctx, state, go } = started();
    const { st, id } = give(ctx, state, 0, 'C0');
    state = go(st, 0, { type: 'resolve_start', card: id });
    const e = state.resolving[0]!.id;
    expect(err(() => go(state, 1, { type: 'resolve_end', entry: e }))).toBe('not-yours');
    expect(
      err(() => go(state, 1, { type: 'resolve_target', entry: e, target: state.players[0].mainCharacter })),
    ).toBe('not-yours');
    expect(err(() => go(state, 1, { type: 'resolve_start', card: id }))).toBe('not-yours');
    expect(err(() => go(state, 0, { type: 'resolve_end', entry: 'r999' }))).toBe('no-such-effect');
    // a deck card or a Plan can't be shown
    expect(err(() => go(state, 0, { type: 'resolve_start', card: state.players[0].deck[0]! }))).toBe(
      'not-showable',
    );
    expect(err(() => go(state, 0, { type: 'resolve_start', card: state.players[0].plans[0]! }))).toBe(
      'not-showable',
    );
  });

  it('toggles targets one at a time', () => {
    let { ctx, state, go } = started();
    const { st, id } = give(ctx, state, 0, 'C0');
    state = go(st, 0, { type: 'resolve_start', card: id });
    const e = state.resolving[0]!.id;
    const t = state.players[1].mainCharacter;
    state = go(state, 0, { type: 'resolve_target', entry: e, target: t });
    expect(state.resolving[0]!.targets).toEqual([t]);
    state = go(state, 0, { type: 'resolve_target', entry: e, target: t });
    expect(state.resolving[0]!.targets).toEqual([]);
    state = go(state, 0, { type: 'resolve_target', entry: e, target: t, on: true });
    state = go(state, 0, { type: 'resolve_target', entry: e, target: t, on: true });
    expect(state.resolving[0]!.targets).toEqual([t]);
  });

  it('is capped, and cleared when the next turn begins', () => {
    let { ctx, state, go } = started();
    for (let i = 0; i < 6; i++) {
      const g = give(ctx, state, 0, `C${i}`);
      state = go(g.st, 0, { type: 'resolve_start', card: g.id });
    }
    const extra = give(ctx, state, 0, 'C7');
    expect(err(() => go(extra.st, 0, { type: 'resolve_start', card: extra.id }))).toBe('too-many-effects');
    state = go(go(state, 0, { type: 'next_phase' }), 0, { type: 'next_phase' });
    expect(state.resolving).toEqual([]);
  });

  it('announces Events automatically (the card itself goes to Retirement)', () => {
    let { ctx, state } = started();
    const { st, id } = give(ctx, state, 0, 'EV');
    const r = apply(ctx, st, 0, { type: 'play', card: id });
    expect(r.state.players[0].retirement).toContain(id);
    expect(r.state.resolving).toMatchObject([{ card: id, by: 0, label: 'Event' }]);
    expect(r.events.some((e) => e.t === 'resolve')).toBe(true);
  });

  it("announces a Story effect on Promote and a Pre-plan on Intervene (owned by the Plan's owner)", () => {
    let { ctx, state, go } = contactReady([{ mine: [0, 'C0'] }, { mine: [0, 'C1'] }, { mine: [0, 'C2'] }]);
    // give player 1 a Pre-plan card on stage I
    const oldPlan = state.players[1].plans[0]!;
    state = go(state, 1, { type: 'move', card: oldPlan, to: { zone: 'hand' } });
    const g = give(ctx, state, 1, 'PRE');
    state = go(g.st, 1, { type: 'move', card: g.id, to: { zone: 'plan', stage: 1 } });
    state = go(state, 0, { type: 'intervene', lane: 0 });
    expect(state.resolving).toMatchObject([{ card: g.id, by: 1, label: 'Pre-plan' }]);
    expect(err(() => go(state, 0, { type: 'resolve_end', entry: state.resolving[0]!.id }))).toBe('not-yours'); // the owner decides
    state = go(state, 1, { type: 'resolve_end', entry: state.resolving[0]!.id });

    state = go(state, 0, { type: 'promote', lane: 1 });
    expect(state.resolving).toMatchObject([{ card: state.players[0].stories[0], by: 0, label: 'Story' }]);
  });
});

describe('scenes and promotion by hand', () => {
  it('draw_scene puts the top Scene face up in your Scene Area, and runs dry cleanly', () => {
    const { ctx, state, go } = started();
    const P = () => state.players[0];
    const top = P().sceneDeck[0]!;
    const before = P().scenes.length;
    const g = go(state, 0, { type: 'draw_scene' });
    expect(g.players[0].scenes).toHaveLength(before + 1);
    expect(g.players[0].scenes.at(-1)).toBe(top);
    expect(g.cards[top]!.faceDown).toBe(false);
    const empty = structuredClone(g);
    empty.players[0].sceneDeck = [];
    expect(err(() => apply(ctx, empty, 0, { type: 'draw_scene' }))).toBe('no-scenes');
    expect(err(() => apply(ctx, g, 1, { type: 'draw_scene' }))).toBeNull(); // each player draws from their own deck
  });

  it('Scenes only ever sit in the Scene Deck or the Scene Area', () => {
    const { ctx, state } = started();
    const scene = state.players[0].scenes[0]!;
    for (const to of [
      { zone: 'hand' },
      { zone: 'retirement' },
      { zone: 'removed' },
      { zone: 'adventure', slot: 0 },
      { zone: 'plan', stage: 1 },
    ] as const)
      expect(err(() => apply(ctx, state, 0, { type: 'move', card: scene, to }))).toBe('scene-stays');
    const g = apply(ctx, state, 0, {
      type: 'move',
      card: scene,
      to: { zone: 'sceneDeck', pos: 'bottom' },
    }).state;
    expect(g.players[0].sceneDeck.at(-1)).toBe(scene);
    // looking at the top of the Scene Deck is allowed, and they can go back
    const r = apply(ctx, g, 0, { type: 'reveal_top', n: 1, zone: 'sceneDeck' }).state;
    expect(r.players[0].revealed).toHaveLength(1);
  });

  it('a plain promote steps the Main Character up one Story at a time, outside Contact too', () => {
    const { ctx, state: begun, go } = started();
    const state = structuredClone(begun);
    const foePlan = state.players[1].plans[3]!;
    state.players[1].plans = [null, null, null, null]; // Plans block a promotion, so clear the way first
    expect(state.players[0].stage).toBe(0);
    let g = go(state, 0, { type: 'promote' });
    expect(g.players[0].stage).toBe(1);
    expect(g.turn.phase).toBe('main'); // no Contact needed, and no lane was used up
    expect(g.lanesDone).toEqual([false, false, false]);
    expect(err(() => apply(ctx, g, 1, { type: 'promote' }))).toBe('not-your-turn');
    g = go(g, 0, { type: 'promote' });
    g = go(g, 0, { type: 'promote' });
    expect(g.players[0].stage).toBe(3);
    // the opponent's Plan on the next stage blocks it unless forced
    g.players[1].plans[3] = foePlan;
    expect(err(() => apply(ctx, g, 0, { type: 'promote' }))).toBe('promote-blocked');
    g = go(g, 0, { type: 'promote', force: true });
    expect(g.status).toBe('over');
    expect(g.winner).toBe(0);
  });
});
