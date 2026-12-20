import type { CardState, GameEvent, GameView, PlayerView } from '@contact/engine';
import type { Card } from './cards';

export type Defs = ReadonlyMap<string, Card>;
export type Seat = 0 | 1;

export const other = (s: Seat): Seat => (s === 0 ? 1 : 0);

/** The two sides as the viewer sees them: `me` is always drawn at the bottom. */
export function sides(view: GameView) {
  const me = view.viewer;
  return { meId: me, oppId: other(me), me: view.players[me], opp: view.players[other(me)] } as {
    meId: Seat;
    oppId: Seat;
    me: PlayerView;
    opp: PlayerView;
  };
}

export const HIDDEN = '?';
export const isHidden = (id: string | null | undefined) => id === HIDDEN;

export const defOf = (defs: Defs, view: GameView, id: string | null | undefined): Card | undefined => {
  const c = id ? view.cards[id] : undefined;
  return c ? defs.get(c.number) : undefined;
};

/** Printed Inspiration plus every modifier the players have added (what the table should show). */
export function inspirationOf(def: Card | undefined, c: CardState | undefined): number | undefined {
  if (def?.inspiration === undefined) return undefined;
  return (
    def.inspiration +
    (c?.mods.reduce((n, m) => n + (m.inspiration ?? 0), 0) ?? 0) +
    (c?.markers.inspiration ?? 0)
  );
}
export function costOf(def: Card | undefined, c: CardState | undefined): number | undefined {
  if (def?.cost === undefined) return undefined;
  return Math.max(0, def.cost + (c?.mods.reduce((n, m) => n + (m.cost ?? 0), 0) ?? 0));
}

/** Items, Presents and Treats on a character, in attach order. */
export const attachmentsOf = (view: GameView, id: string): string[] =>
  Object.values(view.cards)
    .filter((c) => c.attachedTo === id)
    .map((c) => c.id);

/** Where a card is, from the viewer's side. Used to decide which actions make sense. */
export type Where =
  | 'hand'
  | 'adventure'
  | 'scenes'
  | 'plan'
  | 'story'
  | 'retirement'
  | 'revealed'
  | 'looking'
  | 'removed'
  | 'attached'
  | 'deck'
  | 'sceneDeck'
  | 'unknown';
export function whereIs(view: GameView, id: string): { seat: Seat; zone: Where } | null {
  const c = view.cards[id];
  if (!c) return null;
  const P = view.players[c.owner];
  if (c.attachedTo) return { seat: c.owner, zone: 'attached' };
  const zones: [Where, readonly (string | null)[]][] = [
    ['hand', P.hand],
    ['adventure', P.adventure],
    ['scenes', P.scenes],
    ['plan', P.plans],
    ['story', [P.mainCharacter, ...P.stories]],
    ['retirement', P.retirement],
    ['revealed', P.revealed],
    ['looking', P.looking],
    ['removed', P.removed],
  ];
  for (const [zone, list] of zones) if (list.includes(id)) return { seat: c.owner, zone };
  return { seat: c.owner, zone: 'unknown' };
}

const ZONE_WORD: Record<string, string> = {
  deck: 'the deck',
  sceneDeck: 'the Scene Deck',
  hand: 'their hand',
  scenes: 'the Scene Area',
  retirement: 'Retirement',
  revealed: 'the revealed pile',
  looking: 'a private look',
  removed: 'removed from the game',
  adventure: 'the Adventure Area',
  plan: 'a Plan',
  story: 'the Story Area',
  attached: 'a character',
};

export interface LogCtx {
  /** Name of the player in a seat. */
  who(seat: Seat): string;
  /** Name of a card id; `undefined` when the viewer may not see it. */
  name(id: string | undefined): string | undefined;
}

/** One line of the game log for an event, or null for events that do not belong in it (setup noise). */
export function describeEvent(e: GameEvent, c: LogCtx): string | null {
  const who = c.who(e.p as Seat);
  const nm = (id?: string) => c.name(id) ?? 'a card';
  const names = (ids?: string[]) => (ids && ids.length ? ids.map((i) => nm(i)).join(', ') : '');
  const d = e.data ?? {};
  switch (e.t) {
    case 'turn':
      return `Turn ${e.n}: ${who}`;
    case 'phase':
      return `${who} moved to the ${e.text} phase`;
    case 'opening': {
      const r = d.rolls as [number, number] | undefined;
      return r
        ? `Opening roll: ${c.who(0)} ${r[0]}, ${c.who(1)} ${r[1]}. ${who} chooses who goes first`
        : 'Opening roll';
    }
    case 'setup':
      return e.text === 'First player chosen'
        ? `${who} chose ${c.who(d.first as Seat)} to go first`
        : 'Plans and starting Scenes placed';
    case 'mulligan':
      return `${who} took a mulligan`;
    case 'move': {
      if (e.from === 'deck' && e.to === 'hand')
        return `${who} drew ${e.private && !e.card ? 'a card' : nm(e.card)}`;
      if (e.from === 'sceneDeck' && e.to === 'scenes') return `${who} added a Scene`;
      return `${who} moved ${nm(e.card)} to ${ZONE_WORD[e.to ?? ''] ?? e.to}`;
    }
    case 'play': {
      const pay = e.cards?.length
        ? ` (tapped ${e.cards.length} Scene${e.cards.length === 1 ? '' : 's'})`
        : '';
      return `${who} played ${nm(e.card)}${pay}`;
    }
    case 'tap':
      return `${who} ${d.tapped ? 'tapped' : 'untapped'} ${nm(e.card)}`;
    case 'flip':
      return `${who} turned ${nm(e.card)} ${d.faceDown ? 'face down' : 'face up'}`;
    case 'shuffle':
      return `${who} shuffled ${e.text === 'sceneDeck' ? 'their Scene Deck' : 'their deck'}`;
    case 'window':
      return e.text === 'open'
        ? `${who} may flip Scenes for Inspiration before Contact is settled`
        : `${who === 'You' ? 'You are' : `${who} is`} ready for Contact`;
    case 'reveal':
      if (d.hand)
        return d.hide
          ? `${who} stopped showing their hand`
          : `${who} showed ${names(e.cards) || 'their hand'}`;
      return `${who} revealed ${names(e.cards) || 'cards'}`;
    case 'look':
      return `${who} looked at the top ${e.n ?? ''} card${e.n === 1 ? '' : 's'}`;
    case 'mod': {
      if (d.removed) return `${who} removed a modifier from ${nm(e.card)}`;
      const parts = [
        d.inspiration ? `${(d.inspiration as number) > 0 ? '+' : ''}${d.inspiration} Inspiration` : '',
        d.cost ? `${(d.cost as number) > 0 ? '+' : ''}${d.cost} cost` : '',
      ].filter(Boolean);
      return `${who} gave ${nm(e.card)} ${parts.join(', ') || 'a note'}${d.label ? ` (${d.label})` : ''}`;
    }
    case 'marker':
      return e.text === 'inspiration'
        ? `${who} set the Inspiration counters on ${nm(e.card)} to ${(e.n ?? 0) > 0 ? '+' : ''}${e.n ?? 0}`
        : `${who} set ${e.text} to ${e.n} on ${nm(e.card)}`;
    case 'attach':
      return d.token
        ? `${who} added a token to ${nm(d.to as string)}`
        : `${who} attached ${nm(e.card)} to ${nm(d.to as string)}`;
    case 'roll':
      return d.coin
        ? `${who} flipped a coin: ${e.n ? 'tails' : 'heads'}`
        : `${who} rolled a d${d.sides}: ${e.n}`;
    case 'boost':
      return `${who} flipped ${nm(e.card)} for +${e.n} Inspiration on ${nm(d.target as string)}`;
    case 'contact': {
      const t = d.totals as [number, number] | undefined;
      return t
        ? `Contact: ${t[0]} vs ${t[1]}${d.loser === undefined || d.loser === null ? ' (tie)' : ''}`
        : 'Contact';
    }
    case 'promote':
      return `${who} promoted to Story Stage ${e.n}`;
    case 'intervene':
      return `${who} intervened with Plan ${e.n}${d.hasPreplan ? ' (it has a Pre-plan)' : ''}`;
    case 'presents':
      return e.text ?? 'Presents can be unwrapped';
    case 'resolve':
      return d.ended || d.update
        ? null
        : `${who} started resolving ${nm(e.card)}${e.text ? ` (${e.text})` : ''}`;
    case 'over':
      return `Game over: ${e.text}`;
    case 'ping':
    case 'arrow':
      return null; // fx are shown on the table, not logged
    default:
      return null;
  }
}
