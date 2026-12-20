import { nextRandom, shuffleInPlace } from './rng.js';
import type { DeckList } from '../deck.js';
import { defaultRulings, type Rulings } from '../rulings.js';
import { ADVENTURE_SPACES, STARTING_HAND, STORY_COUNT, type CardDef, type PlayerId } from '../types.js';
import type { Action, ZoneRef } from './actions.js';
import {
  EngineError,
  HIDDEN_ZONES,
  type CardId,
  type CardState,
  type GameEvent,
  type GameState,
  type PlayerState,
  type Warning,
  type Zone,
} from './state.js';

export interface Ctx {
  defs: ReadonlyMap<string, CardDef>;
  rulings?: Partial<Rulings>;
}
export interface Result {
  state: GameState;
  events: GameEvent[];
  warnings: Warning[];
}

interface W {
  s: GameState;
  ctx: Ctx;
  R: Rulings;
  ev: GameEvent[];
  warn: Warning[];
}

const other = (p: PlayerId): PlayerId => (p === 0 ? 1 : 0);
const LIST_ZONES = [
  'deck',
  'sceneDeck',
  'hand',
  'scenes',
  'retirement',
  'revealed',
  'looking',
  'removed',
] as const;
type ListZone = (typeof LIST_ZONES)[number];

function def(w: W, id: CardId): CardDef {
  const c = w.s.cards[id];
  const d = c && w.ctx.defs.get(c.number);
  if (!c || !d) throw new EngineError('unknown-card', `Unknown card ${id}`);
  return d;
}
const card = (w: W, id: CardId): CardState => {
  const c = w.s.cards[id];
  if (!c) throw new EngineError('unknown-card', `Unknown card ${id}`);
  return c;
};
const emit = (w: W, e: GameEvent) => void w.ev.push(e);
const warn = (w: W, code: string, message: string) => void w.warn.push({ code, message });

// ---------------------------------------------------------------- locating and moving cards

interface Loc {
  p: PlayerId;
  zone: Zone;
  index: number;
}

function locate(s: GameState, id: CardId): Loc | null {
  for (const p of [0, 1] as const) {
    const P = s.players[p];
    for (const z of LIST_ZONES) {
      const i = P[z].indexOf(id);
      if (i >= 0) return { p, zone: z, index: i };
    }
    let i = P.adventure.indexOf(id);
    if (i >= 0) return { p, zone: 'adventure', index: i };
    i = P.plans.indexOf(id);
    if (i >= 0) return { p, zone: 'plan', index: i };
    if (P.mainCharacter === id || P.stories.includes(id)) return { p, zone: 'story', index: 0 };
  }
  const c = s.cards[id];
  return c?.attachedTo ? { p: c.owner, zone: 'attached', index: 0 } : null;
}

function take(s: GameState, id: CardId, loc: Loc) {
  const P = s.players[loc.p];
  if (loc.zone === 'adventure') P.adventure[loc.index] = null;
  else if (loc.zone === 'plan') P.plans[loc.index] = null;
  else if (loc.zone === 'attached') delete s.cards[id]!.attachedTo;
  else if (loc.zone !== 'story') P[loc.zone as ListZone].splice(loc.index, 1);
}

function attachmentsOf(s: GameState, id: CardId): CardId[] {
  return Object.values(s.cards)
    .filter((c) => c.attachedTo === id)
    .map((c) => c.id);
}

function moveCard(w: W, id: CardId, to: ZoneRef, opts: { faceDown?: boolean; quiet?: boolean } = {}) {
  const s = w.s;
  const c = card(w, id);
  const loc = locate(s, id);
  if (!loc) throw new EngineError('not-on-table', 'That card is not on the table');
  if (loc.zone === 'story') throw new EngineError('immovable', 'Story cards and the Main Character stay put');
  const P = s.players[c.owner];
  let dest: ZoneRef = to;
  // Scenes live in the Scene Deck and the Scene Area, nowhere else (the staging areas only for a look at the top).
  if (
    w.ctx.defs.get(c.number)?.type === 'scene' &&
    !['sceneDeck', 'scenes', 'revealed', 'looking'].includes(to.zone)
  )
    throw new EngineError('scene-stays', 'Scenes only go in the Scene Deck or the Scene Area');
  // Tokens (Presents, Treats) only exist attached to a character; anywhere else they vanish.
  if (w.ctx.defs.get(c.number)?.type === 'token' && to.zone !== 'removed') dest = { zone: 'removed' };

  // Moving within the Adventure Area keeps everything (tapped, modifiers, attachments).
  if (loc.zone === 'adventure' && dest.zone === 'adventure') {
    checkSlot(P, dest.slot, w);
    if (P.adventure[dest.slot]) throw new EngineError('slot-occupied', 'That slot is taken');
    P.adventure[loc.index] = null;
    P.adventure[dest.slot] = id;
    emit(w, { t: 'move', p: c.owner, card: id, from: 'adventure', to: 'adventure', n: dest.slot });
    return;
  }

  if (dest.zone === 'adventure') {
    checkSlot(P, dest.slot, w);
    if (P.adventure[dest.slot]) throw new EngineError('slot-occupied', 'That slot is taken');
  }
  if (dest.zone === 'plan') {
    if (!(dest.stage >= 1 && dest.stage <= STORY_COUNT)) throw new EngineError('bad-stage');
    if (P.plans[dest.stage - 1]) throw new EngineError('slot-occupied', 'That stage already has a Plan');
  }

  if (loc.zone === 'adventure') leaveAdventure(w, id);
  take(s, id, loc);
  if (s.shown) s.shown = s.shown.filter((x) => x !== id);
  c.tapped = false;
  c.mods = [];
  c.markers = {};
  c.faceDown = dest.zone === 'plan' ? true : (opts.faceDown ?? false);

  switch (dest.zone) {
    case 'deck':
    case 'sceneDeck':
      dest.pos === 'bottom' ? P[dest.zone].push(id) : P[dest.zone].unshift(id);
      break;
    case 'adventure':
      P.adventure[dest.slot] = id;
      break;
    case 'plan':
      P.plans[dest.stage - 1] = id;
      break;
    default:
      P[dest.zone].push(id);
  }
  if (!opts.quiet) {
    emit(w, {
      t: 'move',
      p: c.owner,
      card: id,
      from: loc.zone,
      to: dest.zone,
      private: HIDDEN_ZONES.includes(dest.zone),
    });
  }
}

function checkSlot(_P: PlayerState, slot: number, _w: W) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= ADVENTURE_SPACES)
    throw new EngineError('bad-slot', 'Slots are 1 to 3');
}

/** A character leaves the Adventure Area: its Items retire, Presents and Treats go away, its modifiers end. */
function leaveAdventure(w: W, id: CardId) {
  for (const a of attachmentsOf(w.s, id)) {
    const isItem = def(w, a).type === 'item';
    moveCard(w, a, { zone: isItem ? 'retirement' : 'removed' });
  }
  for (const c of Object.values(w.s.cards)) c.mods = c.mods.filter((m) => m.source !== id);
}

// ---------------------------------------------------------------- turn flow

/** The marker whose count is added to a card's Inspiration. */
export const INSPIRATION_MARKER = 'inspiration';
const baseInspiration = (w: W, id: CardId) => def(w, id).inspiration ?? 0;
const totalInspiration = (w: W, id: CardId) =>
  baseInspiration(w, id) +
  card(w, id).mods.reduce((n, m) => n + (m.inspiration ?? 0), 0) +
  (card(w, id).markers[INSPIRATION_MARKER] ?? 0);
const costOf = (w: W, id: CardId) =>
  (def(w, id).cost ?? 0) + card(w, id).mods.reduce((n, m) => n + (m.cost ?? 0), 0);

function draw(w: W, p: PlayerId, n: number) {
  const P = w.s.players[p];
  for (let i = 0; i < n; i++) {
    const top = P.deck[0];
    if (!top) {
      gameOver(w, other(p), 'deck-out', p);
      return;
    }
    moveCard(w, top, { zone: 'hand' });
  }
}

function gameOver(w: W, winner: PlayerId | 'draw', reason: string, p: PlayerId) {
  if (w.s.status === 'over') return;
  w.s.status = 'over';
  w.s.winner = winner;
  w.s.reason = reason;
  emit(w, { t: 'over', p, text: reason, data: { winner } });
}

function beginTurn(w: W, active: PlayerId) {
  const s = w.s;
  s.turn = { n: s.turn.n + 1, active, phase: 'main' };
  s.lanesDone = [false, false, false];
  s.contactWindow = false;
  s.resolving = [];
  const P = s.players[active];
  emit(w, { t: 'turn', p: active, n: s.turn.n });
  for (const id of [...P.scenes, ...P.adventure.filter((x): x is CardId => !!x)]) card(w, id).tapped = false;
  const playersFirstTurn = s.turn.n <= 2;
  // Only the game's very first turn skips the draw; the second player draws normally.
  if (s.turn.n !== 1) draw(w, active, 1);
  if (s.status === 'over') return;
  if (!playersFirstTurn || w.R.firstTurnAddsScene) {
    const top = P.sceneDeck[0];
    if (top)
      (moveCard(w, top, { zone: 'scenes' }, { quiet: true }),
        emit(w, { t: 'move', p: active, card: top, from: 'sceneDeck', to: 'scenes' }));
  }
  const gifts = P.adventure
    .flatMap((id) => (id ? attachmentsOf(s, id) : []))
    .filter((a) => def(w, a).name.includes('Present'));
  if (gifts.length)
    emit(w, { t: 'presents', p: active, cards: gifts, text: 'Presents can be unwrapped now' });
}

function expire(w: W, kinds: ('turn' | 'contact')[]) {
  for (const c of Object.values(w.s.cards))
    c.mods = c.mods.filter((m) => !kinds.includes(m.until as 'turn' | 'contact'));
}

function startGame(w: W) {
  const s = w.s;
  s.status = 'playing';
  for (const p of [0, 1] as const) {
    const P = s.players[p];
    for (let stage = 1; stage <= STORY_COUNT; stage++) {
      const top = P.deck[0];
      if (top) moveCard(w, top, { zone: 'plan', stage }, { quiet: true });
    }
    const scene = P.sceneDeck[0];
    if (scene) moveCard(w, scene, { zone: 'scenes' }, { quiet: true, faceDown: p === s.first });
    if (scene && p === s.first) card(w, scene).faceDown = true;
  }
  emit(w, { t: 'setup', p: s.first, text: 'Plans and starting Scenes placed', data: { first: s.first } });
  s.turn = { n: 0, active: s.first, phase: 'main' };
  beginTurn(w, s.first);
}

// ---------------------------------------------------------------- creating a game

export type GameDeck = DeckList;

export function createGame(ctx: Ctx, decks: [GameDeck, GameDeck], seed: number): Result {
  const R = { ...defaultRulings, ...ctx.rulings };
  const s: GameState = {
    status: 'setup',
    players: [blankPlayer(), blankPlayer()],
    cards: {},
    first: 0,
    turn: { n: 0, active: 0, phase: 'main' },
    lanesDone: [false, false, false],
    resolving: [],
    winner: null,
    rng: seed >>> 0,
    nextMod: 1,
  };
  const w: W = { s, ctx, R, ev: [], warn: [] };
  let next = 0;
  const make = (p: PlayerId, number: string): CardId => {
    if (!ctx.defs.has(number)) throw new EngineError('unknown-card', `Unknown card ${number}`);
    const id = `c${next++}`;
    s.cards[id] = { id, number, owner: p, tapped: false, faceDown: false, mods: [], markers: {} };
    return id;
  };
  for (const p of [0, 1] as const) {
    const d = decks[p];
    const P = s.players[p];
    const main = [...d.main];
    const scene = [...d.scene];
    shuffleInPlace(s, main);
    shuffleInPlace(s, scene);
    P.deck = main.map((n) => make(p, n));
    P.sceneDeck = scene.map((n) => make(p, n));
    const stories = d.story
      .map((n) => ({ n, stage: ctx.defs.get(n)?.stage ?? 0 }))
      .sort((a, b) => a.stage - b.stage);
    if (stories.map((x) => x.stage).join() !== '1,2,3,4')
      throw new EngineError('bad-story', 'Story cards must cover stages I to IV');
    P.stories = stories.map((x) => make(p, x.n));
    if (!d.mainCharacter) throw new EngineError('no-main-character');
    P.mainCharacter = make(p, d.mainCharacter);
    draw(w, p, STARTING_HAND);
  }
  // Opening roll-off: a D20 each, higher roll chooses who goes first (a tie is rolled again).
  const d20 = () => Math.floor(nextRandom(s) * 20) + 1;
  let rolls: [number, number] = [d20(), d20()];
  let rerolls = 0;
  while (rolls[0] === rolls[1] && rerolls < 50) ((rolls = [d20(), d20()]), rerolls++);
  const chooser: PlayerId = rolls[0] > rolls[1] ? 0 : 1;
  s.opening = { rolls, chooser, chosen: false, rerolls };
  s.first = chooser; // until they choose otherwise
  emit(w, { t: 'opening', p: chooser, data: { rolls, rerolls, chooser } });
  return { state: s, events: w.ev, warnings: w.warn };
}

function blankPlayer(): PlayerState {
  return {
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
    mainCharacter: '',
    stage: 0,
    mulliganUsed: false,
    ready: false,
  };
}

// ---------------------------------------------------------------- applying actions

const OPPONENT_OK: Action['type'][] = [
  'add_mod',
  'remove_mod',
  'marker',
  'ping',
  'arrow',
  'roll',
  'coin',
  'concede',
];

export function apply(ctx: Ctx, prev: GameState, actor: PlayerId, action: Action): Result {
  const s = structuredClone(prev);
  const w: W = { s, ctx, R: { ...defaultRulings, ...ctx.rulings }, ev: [], warn: [] };
  if (s.status === 'over') throw new EngineError('game-over', 'The game is over');
  if (
    s.status === 'setup' &&
    !['choose_first', 'mulligan', 'keep', 'concede', 'ping'].includes(action.type)
  ) {
    throw new EngineError('not-started', 'Both players must keep or mulligan first');
  }
  run(w, actor, action);
  return { state: s, events: w.ev, warnings: w.warn };
}

function mustOwn(w: W, actor: PlayerId, id: CardId) {
  if (card(w, id).owner !== actor) throw new EngineError('not-yours', 'That card belongs to your opponent');
}
function mustBeActive(w: W, actor: PlayerId) {
  if (w.s.turn.active !== actor) throw new EngineError('not-your-turn', 'It is not your turn');
}

/** Every card id an action names. */
function referencedCards(a: Action): string[] {
  const out: string[] = [];
  const r = a as unknown as Record<string, unknown>;
  for (const k of ['card', 'target', 'scene', 'from', 'to', 'source'])
    if (typeof r[k] === 'string') out.push(r[k] as string);
  for (const k of ['pay', 'targets'])
    if (Array.isArray(r[k]))
      out.push(...(r[k] as unknown[]).filter((x): x is string => typeof x === 'string'));
  return out;
}

/**
 * You can act on a card you own, or one you can see. An opponent's hand, deck, Plans and private look are not
 * visible, so naming one is refused (it would also let a player probe what is where).
 */
function mustSee(w: W, actor: PlayerId, a: Action) {
  for (const id of referencedCards(a)) {
    const c = w.s.cards[id];
    if (!c || c.owner === actor) continue;
    const zone = locate(w.s, id)?.zone;
    if (
      zone &&
      HIDDEN_ZONES.includes(zone) &&
      !w.s.resolving.some((x) => x.card === id) &&
      !w.s.shown?.includes(id)
    )
      throw new EngineError('hidden-card', 'You cannot see that card');
  }
}

function run(w: W, actor: PlayerId, a: Action) {
  const s = w.s;
  const P = s.players[actor];
  mustSee(w, actor, a);
  if ('card' in a && a.card && !OPPONENT_OK.includes(a.type)) mustOwn(w, actor, a.card);

  switch (a.type) {
    case 'choose_first': {
      const o = s.opening;
      if (s.status !== 'setup') throw new EngineError('already-started');
      if (!o) throw new EngineError('no-roll-off', 'There is no opening roll to act on');
      if (o.chosen) throw new EngineError('already-chosen', 'Who goes first has been decided');
      if (actor !== o.chooser)
        throw new EngineError('not-chooser', 'The player with the higher roll chooses');
      s.first = a.first;
      o.chosen = true;
      emit(w, { t: 'setup', p: actor, text: 'First player chosen', data: { first: s.first } });
      if (s.players[0].ready && s.players[1].ready) startGame(w);
      return;
    }

    case 'mulligan':
    case 'keep': {
      if (s.status !== 'setup') throw new EngineError('already-started');
      if (P.ready) throw new EngineError('already-ready');
      if (a.type === 'mulligan') {
        if (P.mulliganUsed) throw new EngineError('mulligan-used', 'You already used your free mulligan');
        P.mulliganUsed = true;
        for (const id of [...P.hand]) moveCard(w, id, { zone: 'deck' }, { quiet: true });
        shuffleInPlace(s, P.deck);
        draw(w, actor, STARTING_HAND);
        emit(w, { t: 'mulligan', p: actor });
      }
      P.ready = true;
      if (s.players[0].ready && s.players[1].ready && (!s.opening || s.opening.chosen)) startGame(w);
      return;
    }

    case 'move': {
      // Nobody moves their opponent's cards. An effect that would retire one is shown with a ping or arrow,
      // and the opponent retires it themselves.
      mustOwn(w, actor, a.card);
      moveCard(w, a.card, a.to, { faceDown: a.faceDown });
      return;
    }

    case 'draw':
      draw(w, actor, a.n ?? 1);
      return;

    case 'draw_scene': {
      const top = P.sceneDeck[0];
      if (!top) throw new EngineError('no-scenes', 'Your Scene Deck is empty');
      moveCard(w, top, { zone: 'scenes' }, { quiet: true });
      emit(w, { t: 'move', p: actor, card: top, from: 'sceneDeck', to: 'scenes' });
      return;
    }

    case 'reveal_top':
    case 'look_top': {
      const zone = a.type === 'reveal_top' ? (a.zone ?? 'deck') : 'deck';
      const ids = P[zone].slice(0, Math.max(0, Math.min(a.n, 20)));
      for (const id of ids)
        moveCard(w, id, { zone: a.type === 'reveal_top' ? 'revealed' : 'looking' }, { quiet: true });
      emit(w, {
        t: a.type === 'reveal_top' ? 'reveal' : 'look',
        p: actor,
        cards: ids,
        n: ids.length,
        private: a.type === 'look_top',
      });
      return;
    }

    case 'shuffle':
      shuffleInPlace(s, P[a.zone]);
      emit(w, { t: 'shuffle', p: actor, text: a.zone });
      return;

    case 'tap': {
      const c = card(w, a.card);
      c.tapped = a.tapped ?? !c.tapped;
      emit(w, { t: 'tap', p: actor, card: a.card, data: { tapped: c.tapped } });
      return;
    }

    case 'flip': {
      const c = card(w, a.card);
      c.faceDown = a.faceDown ?? !c.faceDown;
      emit(w, { t: 'flip', p: actor, card: a.card, data: { faceDown: c.faceDown } });
      return;
    }

    case 'play': {
      if (s.turn.active !== actor)
        warn(w, 'not-your-turn', 'Playing cards is normally done on your own turn');
      if (s.turn.phase !== 'main') warn(w, 'not-main-phase', 'Cards are normally played in the Main Phase');
      const d = def(w, a.card);
      const loc = locate(s, a.card);
      if (!loc || !['hand', 'revealed', 'looking'].includes(loc.zone))
        throw new EngineError('not-playable', 'Play cards from your hand');
      const cost = a.costOverride ?? costOf(w, a.card);
      const pay = chooseScenes(w, actor, cost, a.pay);
      if (pay === null && !a.force) {
        throw new EngineError(
          'insufficient-harmony',
          `You need ${cost} untapped Scene${cost === 1 ? '' : 's'}`,
        );
      }
      if (d.type === 'character') {
        const slot = a.slot ?? P.adventure.findIndex((x) => !x);
        if (slot < 0) throw new EngineError('adventure-full', 'All 3 slots are full');
        checkSlot(P, slot, w);
        if (P.adventure[slot]) throw new EngineError('slot-occupied', 'That slot is taken');
        for (const sc of pay ?? []) card(w, sc).tapped = true;
        moveCard(w, a.card, { zone: 'adventure', slot });
      } else if (d.type === 'item') {
        const target = a.target;
        if (!target || locate(s, target)?.zone !== 'adventure' || card(w, target).owner !== actor) {
          throw new EngineError('bad-target', 'Choose one of your characters to adorn');
        }
        for (const sc of pay ?? []) card(w, sc).tapped = true;
        attach(w, actor, a.card, target);
      } else if (d.type === 'event') {
        for (const sc of pay ?? []) card(w, sc).tapped = true;
        moveCard(w, a.card, { zone: 'retirement' }, { quiet: true });
      } else {
        throw new EngineError('not-playable', `${d.type} cards are not played`);
      }
      emit(w, { t: 'play', p: actor, card: a.card, cards: pay ?? [], n: cost, data: { type: d.type } });
      // An Event's effect resolves now: show it in the resolution zone (the card itself is already in Retirement).
      if (d.type === 'event') startResolve(w, actor, a.card, 'Event', []);
      return;
    }

    case 'attach': {
      mustOwn(w, actor, a.to);
      if (locate(s, a.to)?.zone !== 'adventure')
        throw new EngineError('bad-target', 'Attach to a character in play');
      attach(w, actor, a.card, a.to);
      return;
    }

    case 'create_token': {
      mustOwn(w, actor, a.to);
      if (w.ctx.defs.get(a.number)?.type !== 'token')
        throw new EngineError('not-a-token', `${a.number} is not a token`);
      if (locate(s, a.to)?.zone !== 'adventure')
        throw new EngineError('bad-target', 'Attach to a character in play');
      const id = `t${Object.keys(s.cards).length}-${s.nextMod++}`;
      s.cards[id] = {
        id,
        number: a.number,
        owner: actor,
        tapped: false,
        faceDown: false,
        mods: [],
        markers: {},
        attachedTo: a.to,
      };
      emit(w, { t: 'attach', p: actor, card: id, data: { to: a.to, token: true } });
      return;
    }

    case 'add_mod': {
      const c = card(w, a.card);
      const id = `m${s.nextMod++}`;
      c.mods.push({
        id,
        inspiration: a.inspiration,
        cost: a.cost,
        until: a.until ?? 'turn',
        source: a.source,
        label: a.label,
      });
      emit(w, {
        t: 'mod',
        p: actor,
        card: a.card,
        data: { id, inspiration: a.inspiration, cost: a.cost, until: a.until ?? 'turn', label: a.label },
      });
      return;
    }
    case 'remove_mod': {
      const c = card(w, a.card);
      c.mods = c.mods.filter((m) => m.id !== a.mod);
      emit(w, { t: 'mod', p: actor, card: a.card, data: { removed: a.mod } });
      return;
    }
    case 'marker': {
      const c = card(w, a.card);
      // Inspiration counters (the C key at the table) can go below zero; plain counters stop at none
      const v = (c.markers[a.key] ?? 0) + a.delta;
      const low = a.key === INSPIRATION_MARKER ? -99 : 0;
      const kept = Math.min(99, Math.max(low, v));
      if (kept === 0) delete c.markers[a.key];
      else c.markers[a.key] = kept;
      emit(w, { t: 'marker', p: actor, card: a.card, text: a.key, n: kept });
      return;
    }

    case 'ping':
      emit(w, { t: 'ping', p: actor, card: a.card, text: a.text });
      return;
    case 'arrow':
      card(w, a.from);
      card(w, a.to);
      emit(w, { t: 'arrow', p: actor, card: a.from, data: { to: a.to }, text: a.text });
      return;

    case 'roll': {
      const sides = Math.max(2, Math.min(a.sides ?? 6, 1000));
      emit(w, { t: 'roll', p: actor, n: Math.floor(nextRandom(s) * sides) + 1, data: { sides } });
      return;
    }
    case 'coin': {
      emit(w, { t: 'roll', p: actor, n: nextRandom(s) < 0.5 ? 0 : 1, data: { sides: 2, coin: true } });
      return;
    }

    case 'next_phase': {
      mustBeActive(w, actor);
      const t = s.turn;
      if (t.phase === 'main') {
        if (t.n <= w.R.contactSkippedTurns) {
          warn(w, 'contact-skipped', 'No Contact Phase on the first two turns');
          enterEnd(w, actor);
        } else {
          t.phase = 'contact';
          s.lanesDone = [false, false, false];
          emit(w, { t: 'phase', p: actor, text: 'contact' });
          // the opponent gets to flip Scenes for Inspiration before any lane is settled
          const foe = s.players[other(actor)];
          s.contactWindow = foe.scenes.some((id) => !card(w, id).faceDown);
          if (s.contactWindow) emit(w, { t: 'window', p: other(actor), text: 'open' });
        }
      } else if (t.phase === 'contact') {
        s.contactWindow = false;
        expire(w, ['contact']);
        enterEnd(w, actor);
      } else {
        if (P.hand.length > w.R.handLimit)
          warn(w, 'hand-limit', `You have ${P.hand.length} cards; discard down to ${w.R.handLimit}`);
        beginTurn(w, other(actor));
      }
      return;
    }

    case 'ready_contact': {
      if (s.turn.active === actor)
        throw new EngineError('not-opponent', 'Your opponent is the one who answers');
      if (s.turn.phase !== 'contact' || !s.contactWindow)
        throw new EngineError('no-window', 'There is nothing to answer right now');
      s.contactWindow = false;
      emit(w, { t: 'window', p: actor, text: 'closed' });
      return;
    }

    case 'reveal_hand': {
      const ids = a.cards ?? [...P.hand];
      for (const id of ids)
        if (!P.hand.includes(id)) throw new EngineError('not-in-hand', 'That card is not in your hand');
      const shown = new Set(s.shown ?? []);
      for (const id of ids) a.hide ? shown.delete(id) : shown.add(id);
      s.shown = [...shown];
      emit(w, {
        t: 'reveal',
        p: actor,
        cards: a.hide ? undefined : ids,
        n: ids.length,
        data: { hand: true, hide: !!a.hide },
      });
      return;
    }

    case 'boost': {
      const sc = card(w, a.scene);
      mustOwn(w, actor, a.scene);
      if (locate(s, a.scene)?.zone !== 'scenes')
        throw new EngineError('bad-target', 'Boost by flipping a Scene in your Scene Area');
      if (sc.faceDown) warn(w, 'already-flipped', 'That Scene is already face-down');
      if (s.turn.phase !== 'contact') warn(w, 'not-contact', 'Ins Boosts are used during Contact');
      sc.faceDown = true;
      card(w, a.target).mods.push({
        id: `m${s.nextMod++}`,
        inspiration: a.amount,
        until: 'contact',
        source: a.scene,
        label: a.label ?? 'Boost',
      });
      emit(w, { t: 'boost', p: actor, card: a.scene, n: a.amount, data: { target: a.target } });
      return;
    }

    case 'resolve_lane': {
      mustBeActive(w, actor);
      contactOpen(w);
      if (s.turn.phase !== 'contact')
        throw new EngineError('not-contact', 'Lanes are resolved in the Contact Phase');
      const lane = checkLane(a.lane);
      earlierLanesWarn(w, lane);
      const mine = P.adventure[lane];
      const theirs = s.players[other(actor)].adventure[lane];
      if (mine && theirs) {
        const [x, y] = [totalInspiration(w, mine), totalInspiration(w, theirs)];
        const loser = x === y ? 'both' : x > y ? 'theirs' : 'mine';
        emit(w, {
          t: 'contact',
          p: actor,
          card: mine,
          cards: [mine, theirs],
          n: lane,
          data: { totals: [x, y], loser },
        });
        if (loser !== 'theirs') moveCard(w, mine, { zone: 'retirement' });
        if (loser !== 'mine') moveCard(w, theirs, { zone: 'retirement' });
      } else if (mine) {
        throw new EngineError('choose-action', 'This lane is open: Promote or Intervene');
      }
      s.lanesDone[lane] = true;
      return;
    }

    case 'promote': {
      mustBeActive(w, actor);
      // With a lane, this settles an open Contact lane. Without one it is a plain promotion (a card effect, or a
      // correction): the Main Character just steps up one Story.
      const lane = a.lane === undefined ? null : checkLane(a.lane);
      if (lane !== null) {
        if (s.turn.phase !== 'contact')
          throw new EngineError('not-contact', 'Promote during the Contact Phase');
        contactOpen(w);
        earlierLanesWarn(w, lane);
        openLaneCheck(w, actor, lane);
      }
      if (P.stage >= 4) throw new EngineError('at-max-stage');
      const foe = s.players[other(actor)];
      if (foe.plans[P.stage] && !a.force)
        throw new EngineError('promote-blocked', 'Your opponent has a Plan on that stage; Intervene first');
      P.stage = (P.stage + 1) as PlayerState['stage'];
      if (lane !== null) s.lanesDone[lane] = true;
      emit(w, { t: 'promote', p: actor, card: P.stories[P.stage - 1], n: P.stage });
      if (P.stage < 4) startResolve(w, actor, P.stories[P.stage - 1]!, 'Story', []);
      if (P.stage === 4) gameOver(w, actor, 'story-complete', actor);
      return;
    }

    case 'intervene': {
      mustBeActive(w, actor);
      if (s.turn.phase !== 'contact')
        throw new EngineError('not-contact', 'Intervene during the Contact Phase');
      const lane = checkLane(a.lane);
      contactOpen(w);
      earlierLanesWarn(w, lane);
      openLaneCheck(w, actor, lane);
      const foe = s.players[other(actor)];
      const i = foe.plans.findIndex((x) => !!x);
      if (i < 0) throw new EngineError('no-plans', 'Your opponent has no Plans left');
      const id = foe.plans[i]!;
      moveCard(w, id, { zone: 'revealed' }, { quiet: true });
      s.lanesDone[lane] = true;
      const hasPreplan = !!def(w, id).effects?.some((e) => e.trigger === 'preplan');
      emit(w, { t: 'intervene', p: actor, card: id, n: i + 1, data: { hasPreplan, owner: other(actor) } });
      if (hasPreplan) startResolve(w, other(actor), id, 'Pre-plan', []);
      return;
    }

    case 'resolve_start':
      startResolve(w, actor, a.card, a.label, a.targets ?? []);
      return;

    case 'resolve_target': {
      const entry = ownEntry(w, actor, a.entry);
      checkTargets(w, actor, [a.target]);
      const has = entry.targets.includes(a.target);
      const on = a.on ?? !has;
      if (on && !has) {
        if (entry.targets.length >= MAX_TARGETS)
          throw new EngineError('too-many-targets', 'That is a lot of targets');
        entry.targets.push(a.target);
      } else if (!on) entry.targets = entry.targets.filter((t) => t !== a.target);
      emit(w, {
        t: 'resolve',
        p: actor,
        card: entry.card,
        cards: entry.targets,
        data: { entry: entry.id, label: entry.label, update: true },
      });
      return;
    }

    case 'resolve_end': {
      const entry = ownEntry(w, actor, a.entry);
      s.resolving = s.resolving.filter((r) => r.id !== entry.id);
      emit(w, { t: 'resolve', p: actor, card: entry.card, data: { entry: entry.id, ended: true } });
      return;
    }

    case 'concede':
      gameOver(w, other(actor), 'concede', actor);
      return;
  }
}

const MAX_RESOLVING = 6;
const MAX_TARGETS = 10;
/** Zones whose contents both players can see (or that are yours alone to see, for your own hand). */
const SHOWN_ZONES: Zone[] = ['adventure', 'scenes', 'retirement', 'revealed', 'removed', 'story', 'attached'];

function startResolve(w: W, owner: PlayerId, id: CardId, label: string | undefined, targets: CardId[]) {
  const s = w.s;
  const loc = locate(s, id);
  if (!loc) throw new EngineError('not-on-table', 'That card is not on the table');
  // Only cards you could legitimately show: never a deck, a Plan, or your private look-ahead by accident.
  if (!(SHOWN_ZONES.includes(loc.zone) || loc.zone === 'hand' || loc.zone === 'looking')) {
    throw new EngineError('not-showable', 'That card cannot be shown from where it is');
  }
  if (s.resolving.length >= MAX_RESOLVING)
    throw new EngineError('too-many-effects', 'Finish a resolving effect first');
  checkTargets(w, owner, targets);
  const entry = {
    id: `r${s.nextMod++}`,
    card: id,
    by: owner,
    label: label?.slice(0, 40),
    targets: [...new Set(targets)],
  };
  if (entry.targets.length > MAX_TARGETS)
    throw new EngineError('too-many-targets', 'That is a lot of targets');
  s.resolving.push(entry);
  emit(w, {
    t: 'resolve',
    p: owner,
    card: id,
    cards: entry.targets,
    data: { entry: entry.id, label: entry.label },
  });
}

/** Targets must be something both players can see, so pointing at a hidden card never leaks it. */
function checkTargets(w: W, actor: PlayerId, ids: CardId[]) {
  for (const t of ids) {
    const loc = locate(w.s, t);
    if (!loc) throw new EngineError('bad-target', 'That target is not on the table');
    const visible = SHOWN_ZONES.includes(loc.zone) || (loc.zone === 'hand' && loc.p === actor);
    if (!visible) throw new EngineError('bad-target', 'You can only target cards both players can see');
  }
}

function ownEntry(w: W, actor: PlayerId, entryId: string) {
  const e = w.s.resolving.find((r) => r.id === entryId);
  if (!e) throw new EngineError('no-such-effect', 'That effect is no longer resolving');
  if (e.by !== actor) throw new EngineError('not-yours', "Only the effect's owner can change it");
  return e;
}

/** Lanes wait while the opponent still has their chance to flip Scenes. */
function contactOpen(w: W) {
  if (w.s.contactWindow)
    throw new EngineError(
      'contact-window',
      'Your opponent can still flip Scenes for Inspiration; wait for them',
    );
}

function checkLane(lane: number): 0 | 1 | 2 {
  if (!Number.isInteger(lane) || lane < 0 || lane > 2) throw new EngineError('bad-lane', 'Lanes are 1 to 3');
  return lane as 0 | 1 | 2;
}
function earlierLanesWarn(w: W, lane: number) {
  if (w.s.lanesDone.slice(0, lane).some((d) => !d))
    warn(w, 'lane-order', 'Lanes are normally resolved left to right');
}
function openLaneCheck(w: W, actor: PlayerId, lane: number) {
  const mine = w.s.players[actor].adventure[lane];
  const theirs = w.s.players[other(actor)].adventure[lane];
  if (!mine) throw new EngineError('no-character', 'You need a character in that lane');
  if (theirs) throw new EngineError('lane-contested', 'That lane is contested; resolve the Contact instead');
}

function enterEnd(w: W, actor: PlayerId) {
  w.s.turn.phase = 'end';
  expire(w, ['turn', 'contact']);
  emit(w, { t: 'phase', p: actor, text: 'end' });
}

function attach(w: W, actor: PlayerId, id: CardId, to: CardId) {
  const d = def(w, id);
  if (d.type === 'item') {
    // One Item per character: a new one replaces the old one (203.0.0).
    for (const old of attachmentsOf(w.s, to))
      if (def(w, old).type === 'item' && old !== id) moveCard(w, old, { zone: 'retirement' });
  }
  const loc = locate(w.s, id);
  if (loc && loc.zone !== 'attached') take(w.s, id, loc);
  const c = card(w, id);
  c.attachedTo = to;
  c.tapped = false;
  emit(w, { t: 'attach', p: actor, card: id, data: { to } });
}

/** Choose which Scenes to tap. Prefers already face-down ones so face-up Scenes keep their Ins Boost. null = can't pay. */
function chooseScenes(w: W, actor: PlayerId, cost: number, pay?: CardId[]): CardId[] | null {
  const P = w.s.players[actor];
  if (cost <= 0) return [];
  if (pay) {
    for (const id of pay) {
      if (!P.scenes.includes(id)) throw new EngineError('bad-payment', 'Pay with your own Scenes');
      if (card(w, id).tapped) throw new EngineError('bad-payment', 'That Scene is already tapped');
    }
    if (new Set(pay).size !== pay.length)
      throw new EngineError('bad-payment', 'Each Scene can be tapped once');
    if (pay.length !== cost) warn(w, 'cost-mismatch', `Cost is ${cost} but you tapped ${pay.length}`);
    return pay;
  }
  const free = P.scenes
    .filter((id) => !card(w, id).tapped)
    .sort((x, y) => Number(card(w, y).faceDown) - Number(card(w, x).faceDown));
  return free.length >= cost ? free.slice(0, cost) : null;
}
