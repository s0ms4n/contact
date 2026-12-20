import type { PlayerId } from '../types.js';
import type { CardId, CardState, GameEvent, GameState, PlayerState } from './state.js';

export const HIDDEN = '?';

export interface PlayerView extends Omit<PlayerState, 'deck' | 'sceneDeck' | 'hand' | 'looking' | 'plans'> {
  /** Hidden zones are arrays of '?' so the client can still show counts. */
  deck: CardId[];
  sceneDeck: CardId[];
  hand: CardId[];
  looking: CardId[];
  plans: (CardId | null)[];
}

export interface GameView extends Omit<GameState, 'players' | 'cards' | 'rng'> {
  viewer: PlayerId;
  players: [PlayerView, PlayerView];
  cards: Record<CardId, CardState>;
}

const hide = (ids: CardId[]) => ids.map(() => HIDDEN);

/**
 * What one player may see. Both decks, the opponent's hand and private look-ahead, and **everyone's Plans**
 * (even your own) are replaced by '?', and the cards behind them are left out of `cards` so their identity can't leak.
 */
export function viewFor(state: GameState, viewer: PlayerId): GameView {
  const secret = new Set<CardId>();
  const players = state.players.map((P, i) => {
    const mine = i === viewer;
    const v: PlayerView = {
      ...P,
      deck: hide(P.deck),
      sceneDeck: hide(P.sceneDeck),
      hand: mine ? P.hand : P.hand.map((id) => (state.shown?.includes(id) ? id : HIDDEN)),
      looking: mine ? P.looking : hide(P.looking),
      plans: P.plans.map((x) => (x ? HIDDEN : null)),
    };
    P.deck.forEach((id) => secret.add(id));
    P.sceneDeck.forEach((id) => secret.add(id));
    P.plans.forEach((id) => id && secret.add(id));
    if (!mine) {
      P.hand.forEach((id) => !state.shown?.includes(id) && secret.add(id));
      P.looking.forEach((id) => secret.add(id));
    }
    return v;
  }) as [PlayerView, PlayerView];

  // A card shown in the resolution zone is visible to both players (that is the point of showing it),
  // even if it is still in its owner's hand. Nothing else about that hand is revealed.
  for (const r of state.resolving) secret.delete(r.card);

  const cards: Record<CardId, CardState> = {};
  for (const [id, c] of Object.entries(state.cards)) if (!secret.has(id)) cards[id] = c;
  const { rng: _rng, players: _p, cards: _c, ...rest } = state;
  (void _rng, _p, _c);
  // a target the viewer cannot see is shown as a hidden card rather than by its id
  const resolving = rest.resolving.map((r) => ({
    ...r,
    targets: r.targets.map((t) => (cards[t] ? t : HIDDEN)),
  }));
  return { ...rest, resolving, viewer, players, cards };
}

/** Strip identities from events the viewer isn't entitled to (cards moving into hidden zones, private looks). */
export function redactEvents(events: GameEvent[], viewer: PlayerId): GameEvent[] {
  return events.map((e) => {
    if (!e.private || e.p === viewer) return e;
    const { card: _card, cards, ...rest } = e;
    void _card;
    return { ...rest, n: cards?.length ?? rest.n };
  });
}
