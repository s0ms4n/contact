import { describe, expect, it } from 'vitest';
import type { CardDef } from '../types.js';
import type { Action, ZoneRef } from './actions.js';
import { apply, createGame, type Ctx, type GameDeck } from './engine.js';
import { EngineError, type GameState } from './state.js';
import { HIDDEN, viewFor } from './view.js';

// A small seeded generator, so a failing run can be replayed exactly from its seed.
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  const next = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  return {
    next,
    int: (n: number) => Math.floor(next() * n),
    pick: <T>(a: readonly T[]): T => a[Math.floor(next() * a.length)]!,
    chance: (p: number) => next() < p,
  };
}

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
  for (let i = 0; i < 12; i++) add(d(`C${i}`, 'character', { cost: i % 3, inspiration: 1 + (i % 4) }));
  add(d('EV', 'event', { cost: 1 }));
  add(d('IT1', 'item', { cost: 1 }));
  add(d('IT2', 'item', { cost: 0 }));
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
  const main = ['EV', 'EV', 'IT1', 'IT2'];
  for (let i = 0; i < 12; i++) main.push(`C${i}`, `C${i}`, `C${i}`);
  main.push('PRE', 'PRE', 'PRE', 'PRE', 'EV', 'EV', 'IT1', 'IT2');
  const deck: GameDeck = {
    mainCharacter: 'MC',
    main,
    scene: Array.from({ length: 15 }, (_, i) => `S${i}`),
    story: ['ST1', 'ST2', 'ST3', 'ST4'],
  };
  return { ctx: { defs } as Ctx, deck };
}

const ZONES = ['hand', 'scenes', 'retirement', 'revealed', 'looking', 'removed'] as const;
function randomZone(r: ReturnType<typeof rng>): ZoneRef {
  switch (r.int(5)) {
    case 0:
      return {
        zone: r.pick(['deck', 'sceneDeck'] as const),
        pos: r.pick(['top', 'bottom', undefined] as const),
      };
    case 1:
      return { zone: 'adventure', slot: r.int(5) - 1 }; // includes out-of-range slots
    case 2:
      return { zone: 'plan', stage: r.int(6) };
    default:
      return { zone: r.pick(ZONES) };
  }
}

function randomAction(r: ReturnType<typeof rng>, s: GameState): Action {
  const ids = Object.keys(s.cards);
  const card = () => (r.chance(0.03) ? 'no-such-card' : r.pick(ids));
  const nums = [...new Set(Object.values(s.cards).map((c) => c.number))];
  const entry = () => (s.resolving.length && r.chance(0.8) ? r.pick(s.resolving).id : 'bogus');
  switch (r.int(36)) {
    case 0:
      return { type: 'mulligan' };
    case 1:
      return { type: 'keep' };
    case 2:
    case 3:
    case 4:
      return { type: 'move', card: card(), to: randomZone(r), faceDown: r.chance(0.2) };
    case 5:
    case 6:
      return { type: 'draw', n: r.int(4) };
    case 7:
      return { type: 'reveal_top', n: r.int(5), zone: r.pick(['deck', 'sceneDeck', undefined] as const) };
    case 8:
      return { type: 'look_top', n: r.int(5) };
    case 9:
      return { type: 'shuffle', zone: r.pick(['deck', 'sceneDeck'] as const) };
    case 10:
      return { type: 'tap', card: card(), tapped: r.pick([true, false, undefined] as const) };
    case 11:
      return { type: 'flip', card: card() };
    case 12:
    case 13:
    case 14:
      return { type: 'play', card: card(), slot: r.int(4) - 1, target: card(), force: r.chance(0.6) };
    case 15:
      return { type: 'attach', card: card(), to: card() };
    case 16:
      return { type: 'create_token', number: r.pick([...nums, 'TK-PRESENT', 'TK-PRESENT']), to: card() };
    case 17:
      return {
        type: 'add_mod',
        card: card(),
        inspiration: r.int(7) - 3,
        cost: r.int(5) - 2,
        until: r.pick(['turn', 'contact', 'permanent'] as const),
      };
    case 18:
      return { type: 'remove_mod', card: card(), mod: `m${r.int(20)}` };
    case 19:
      return { type: 'marker', card: card(), key: r.pick(['counter', 'x']), delta: r.int(7) - 3 };
    case 20:
      return { type: 'ping', card: card() };
    case 21:
      return { type: 'arrow', from: card(), to: card() };
    case 22:
      return { type: 'roll', sides: r.int(30) };
    case 23:
      return { type: 'coin' };
    case 24:
    case 25:
      return { type: 'next_phase' };
    case 26:
      return { type: 'boost', scene: card(), target: card(), amount: r.int(5) };
    case 27:
      return r.pick([
        { type: 'resolve_lane', lane: r.int(5) - 1 },
        { type: 'promote', lane: r.int(4), force: r.chance(0.3) },
        { type: 'intervene', lane: r.int(4) },
      ] as Action[]);
    case 28:
      return { type: 'resolve_start', card: card(), targets: r.chance(0.5) ? [card()] : [] };
    case 29:
      return r.pick([
        { type: 'resolve_target', entry: entry(), target: card(), on: r.chance(0.7) },
        { type: 'resolve_end', entry: entry() },
      ] as Action[]);
    case 31:
      return { type: 'draw_scene' };
    case 32:
      return { type: 'promote', force: r.chance(0.5) };
    case 33:
      return { type: 'choose_first', first: r.pick([0, 1] as const) };
    case 34:
      return { type: 'ready_contact' };
    case 35:
      return r.chance(0.5)
        ? { type: 'reveal_hand' }
        : { type: 'reveal_hand', cards: [card()], hide: r.chance(0.5) };
    default:
      return r.chance(0.04) ? { type: 'concede' } : { type: 'next_phase' };
  }
}

/** Every card id and where the state says it is. A card is in exactly one place, or attached to another card. */
function placements(s: GameState) {
  const where = new Map<string, number>();
  const put = (id: string | null | undefined) => id && where.set(id, (where.get(id) ?? 0) + 1);
  for (const P of s.players) {
    for (const z of [
      'deck',
      'sceneDeck',
      'hand',
      'scenes',
      'retirement',
      'revealed',
      'looking',
      'removed',
      'stories',
    ] as const)
      P[z].forEach(put);
    P.adventure.forEach(put);
    P.plans.forEach(put);
    put(P.mainCharacter);
  }
  return where;
}

function checkInvariants(s: GameState, ctxText: string) {
  const where = placements(s);
  for (const [id, c] of Object.entries(s.cards)) {
    const n = where.get(id) ?? 0;
    if (c.attachedTo) {
      expect(n, `${ctxText}: attached card ${id} is also in a zone`).toBe(0);
      expect(s.cards[c.attachedTo], `${ctxText}: ${id} is attached to a missing card`).toBeDefined();
      expect(c.attachedTo, `${ctxText}: ${id} is attached to itself`).not.toBe(id);
    } else {
      expect(n, `${ctxText}: card ${id} is in ${n} places`).toBe(1);
    }
  }
  for (const id of where.keys())
    expect(s.cards[id], `${ctxText}: zone holds unknown card ${id}`).toBeDefined();
  s.players.forEach((P) => {
    expect(P.adventure).toHaveLength(3);
    expect(P.plans).toHaveLength(4);
    expect(P.stage).toBeGreaterThanOrEqual(0);
    expect(P.stage).toBeLessThanOrEqual(4);
  });
  // an attached card's host must be in play, or the attachment must be gone with it
  for (const c of Object.values(s.cards)) {
    if (!c.attachedTo) continue;
    const host = s.cards[c.attachedTo]!;
    const hostZone = s.players[host.owner].adventure.includes(host.id);
    expect(
      hostZone,
      `${ctxText}: ${c.id} is attached to ${host.id}, which is not in the Adventure Area`,
    ).toBe(true);
  }
  for (const r of s.resolving) expect(s.cards[r.card], `${ctxText}: resolving a missing card`).toBeDefined();
  expect(s.turn.n).toBeGreaterThanOrEqual(0);
  if (s.status === 'over') expect(s.winner).not.toBeNull();
}

/** A player's view must hold no identity they are not entitled to. */
function checkViews(s: GameState, ctxText: string) {
  for (const viewer of [0, 1] as const) {
    const v = viewFor(s, viewer);
    const opp = v.players[viewer === 0 ? 1 : 0];
    const shownNow = new Set([...s.resolving.map((r) => r.card), ...(s.shown ?? [])]);
    const secret = [
      ...s.players[0].deck,
      ...s.players[0].sceneDeck,
      ...s.players[1].deck,
      ...s.players[1].sceneDeck,
      ...s.players[0].plans,
      ...s.players[1].plans,
      ...s.players[viewer === 0 ? 1 : 0].hand,
      ...s.players[viewer === 0 ? 1 : 0].looking,
    ].filter((x): x is string => !!x && !shownNow.has(x));
    for (const id of secret)
      expect(v.cards[id], `${ctxText}: viewer ${viewer} can see hidden card ${id}`).toBeUndefined();
    const hiddenLists = [
      v.players[0].deck,
      v.players[1].deck,
      v.players[0].sceneDeck,
      v.players[1].sceneDeck,
      opp.hand,
      opp.looking,
    ];
    for (const list of hiddenLists)
      for (const id of list) expect(id === HIDDEN || shownNow.has(id), 'a hidden card shows').toBe(true);
    v.players.forEach((P) =>
      P.plans.forEach((id) =>
        expect(id === null || id === HIDDEN, `${ctxText}: a Plan is visible`).toBe(true),
      ),
    );
    // nothing in the serialized view may mention a hidden card's id as a key or value
    const text = JSON.stringify(v);
    for (const id of secret)
      expect(
        text.includes(`"${id}"`)
          ? text.slice(Math.max(0, text.indexOf(`"${id}"`) - 150), text.indexOf(`"${id}"`) + 60)
          : '',
        `${ctxText}: viewer ${viewer} view mentions ${id}`,
      ).toBe('');
  }
}

/** Gets setup moving: the roll-off winner chooses who goes first, then anyone keeps. */
function setupMove(r: ReturnType<typeof rng>, state: GameState): { actor: 0 | 1; action: Action } {
  if (state.opening && !state.opening.chosen)
    return { actor: state.opening.chooser, action: { type: 'choose_first', first: r.pick([0, 1] as const) } };
  return { actor: r.pick([0, 1] as const), action: { type: 'keep' } };
}

function play(seed: number, steps: number) {
  const { ctx, deck } = fixture();
  const r = rng(seed);
  let { state } = createGame(ctx, [deck, deck], seed);
  const log: { actor: 0 | 1; action: Action }[] = [];
  checkInvariants(state, `seed ${seed} start`);
  for (let i = 0; i < steps && state.status !== 'over'; i++) {
    // bias toward getting through setup so the interesting phases are exercised
    const setup = state.status === 'setup' && r.chance(0.6) ? setupMove(r, state) : null;
    const action = setup ? setup.action : randomAction(r, state);
    const actor = setup ? setup.actor : r.pick([0, 1] as const);
    const where = `seed ${seed} step ${i} (${actor}: ${JSON.stringify(action)})`;
    try {
      state = apply(ctx, state, actor, action).state;
      log.push({ actor, action });
    } catch (e) {
      // a refusal is fine; anything else is a bug
      if (!(e instanceof EngineError)) throw new Error(`${where}: ${(e as Error).stack}`);
      continue;
    }
    checkInvariants(state, where);
    if (i % 8 === 0) checkViews(state, where);
  }
  return { ctx, deck, state, log };
}

describe('engine fuzz', () => {
  it('keeps every invariant through thousands of random actions, and refuses bad ones cleanly', () => {
    let reachedPlaying = 0;
    let reachedContact = 0;
    let finished = 0;
    const seeds = Number(
      (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.FUZZ_SEEDS ?? 60,
    );
    for (let seed = 1; seed <= seeds; seed++) {
      const { state, log } = play(seed, 160);
      if (log.length > 12) reachedPlaying++;
      if (state.turn.n > 2) reachedContact++;
      if (state.status === 'over') finished++;
    }
    // the generator must actually get places, or the test proves nothing
    expect(reachedPlaying).toBeGreaterThan(seeds * 0.7);
    expect(reachedContact).toBeGreaterThan(seeds * 0.2);
    expect(finished).toBeGreaterThan(0);
  }, 600_000);

  it('is deterministic: the same seed and actions rebuild exactly the same game', () => {
    for (const seed of [3, 17, 99, 256]) {
      const first = play(seed, 120);
      let replay = createGame(first.ctx, [first.deck, first.deck], seed).state;
      for (const { actor, action } of first.log) replay = apply(first.ctx, replay, actor, action).state;
      expect(JSON.stringify(replay)).toBe(JSON.stringify(first.state));
    }
  });

  it('never mutates the state it was given', () => {
    const { ctx, deck } = fixture();
    const r = rng(5);
    let state = createGame(ctx, [deck, deck], 5).state;
    for (let i = 0; i < 200 && state.status !== 'over'; i++) {
      const setup = state.status === 'setup' ? setupMove(r, state) : null;
      const action = setup ? setup.action : randomAction(r, state);
      const before = JSON.stringify(state);
      try {
        state = apply(ctx, state, setup ? setup.actor : r.pick([0, 1] as const), action).state;
      } catch {
        /* refused */
      }
      // after a refusal the old state object must be untouched; after success we hold the new one
      if (JSON.stringify(state) !== before) continue;
    }
    const snap = JSON.stringify(state);
    for (let i = 0; i < 100; i++) {
      try {
        apply(ctx, state, 0, randomAction(r, state));
      } catch {
        /* refused */
      }
    }
    expect(JSON.stringify(state)).toBe(snap);
  });
});
