import type { PlayerId } from '../types.js';

export type CardId = string;
/** Zones a card can sit in. `story` (stories, main character) is fixed; `attached` means on another card. */
export type Zone =
  | 'deck'
  | 'sceneDeck'
  | 'hand'
  | 'scenes'
  | 'retirement'
  | 'revealed'
  | 'looking'
  | 'removed'
  | 'adventure'
  | 'plan'
  | 'story'
  | 'attached';

/** Zones whose contents the opponent (and, for plans, even the owner) must not see. */
export const HIDDEN_ZONES: readonly Zone[] = ['deck', 'sceneDeck', 'hand', 'plan', 'looking'];

export interface Modifier {
  id: string;
  inspiration?: number;
  cost?: number;
  /** turn: until the End Phase; contact: until this Contact ends; permanent: until removed or the source leaves. */
  until: 'turn' | 'contact' | 'permanent';
  /** If set, the modifier ends automatically when this card leaves the Adventure Area. */
  source?: CardId;
  label?: string;
}

export interface CardState {
  id: CardId;
  number: string;
  owner: PlayerId;
  tapped: boolean;
  /** Scenes: flipped down after an Ins Boost or Explore. Plans are always face-down. */
  faceDown: boolean;
  attachedTo?: CardId;
  mods: Modifier[];
  markers: Record<string, number>;
}

export interface PlayerState {
  deck: CardId[]; // index 0 is the top
  sceneDeck: CardId[];
  hand: CardId[];
  scenes: CardId[];
  retirement: CardId[];
  revealed: CardId[];
  looking: CardId[];
  removed: CardId[];
  adventure: (CardId | null)[]; // 3 slots
  plans: (CardId | null)[]; // 4, index = stage - 1
  stories: CardId[]; // stage I to IV
  mainCharacter: CardId;
  /** 0 = before Stage I. Reaching 4 wins. */
  stage: 0 | 1 | 2 | 3 | 4;
  mulliganUsed: boolean;
  ready: boolean;
}

/**
 * An effect that is "going off" right now. It only *displays* a card and what it targets, so both players can see
 * what is resolving; it never moves the card. The card stays wherever it is (hand, in play, Retirement...).
 */
export interface ResolveEntry {
  id: string;
  card: CardId;
  /** The card's owner, who controls the entry. */
  by: PlayerId;
  /** What is happening, e.g. "Appear", "Event", "Story", "Pre-plan". */
  label?: string;
  targets: CardId[];
}

export type TurnPhase = 'main' | 'contact' | 'end';

export interface GameState {
  status: 'setup' | 'playing' | 'over';
  players: [PlayerState, PlayerState];
  cards: Record<CardId, CardState>;
  first: PlayerId;
  /**
   * The opening D20 roll-off. Each player rolls; the higher roll chooses who goes first (`choose_first`). A tie is
   * rolled again, so `rolls` always differ. Absent in games saved before this existed (they were already decided).
   */
  opening?: { rolls: [number, number]; chooser: PlayerId; chosen: boolean; rerolls: number };
  turn: { n: number; active: PlayerId; phase: TurnPhase };
  /**
   * True from the start of a Contact Phase until the opponent says they are ready (`ready_contact`): their chance to
   * flip Scenes for Inspiration before the active player settles any lane. Not opened if they have no Scene face up.
   */
  contactWindow?: boolean;
  /** Cards in a hand that their owner has shown to the opponent. A card stops being shown when it leaves the hand. */
  shown?: CardId[];
  /** Which lanes have been dealt with this Contact phase. */
  lanesDone: [boolean, boolean, boolean];
  /** Active effects shown in the resolution zone. Cleared when a new turn begins. */
  resolving: ResolveEntry[];
  winner: PlayerId | 'draw' | null;
  reason?: string;
  rng: number;
  nextMod: number;
}

export type EventType =
  | 'setup'
  | 'turn'
  | 'phase'
  | 'move'
  | 'tap'
  | 'flip'
  | 'play'
  | 'shuffle'
  | 'reveal'
  | 'look'
  | 'mod'
  | 'marker'
  | 'attach'
  | 'ping'
  | 'arrow'
  | 'roll'
  | 'boost'
  | 'contact'
  | 'promote'
  | 'intervene'
  | 'resolve'
  | 'presents'
  | 'mulligan'
  | 'opening'
  | 'window'
  | 'over';

export interface GameEvent {
  t: EventType;
  p: PlayerId;
  card?: CardId;
  cards?: CardId[];
  from?: Zone;
  to?: Zone;
  n?: number;
  text?: string;
  /** True when the opponent must not learn which card this was about. */
  private?: boolean;
  data?: Record<string, unknown>;
}

export interface Warning {
  code: string;
  message: string;
}

export class EngineError extends Error {
  constructor(
    public code: string,
    message?: string,
  ) {
    super(message ?? code);
  }
}
