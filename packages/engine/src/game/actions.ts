import type { CardId } from './state.js';

/** Where a card goes. It always goes to its owner's side of the table. */
export type ZoneRef =
  | { zone: 'deck' | 'sceneDeck'; pos?: 'top' | 'bottom' }
  | { zone: 'hand' | 'scenes' | 'retirement' | 'revealed' | 'looking' | 'removed' }
  | { zone: 'adventure'; slot: number }
  | { zone: 'plan'; stage: number };

export type Action =
  // setup
  | { type: 'choose_first'; first: 0 | 1 } // the winner of the opening roll decides who goes first
  | { type: 'mulligan' }
  | { type: 'keep' }
  // moving things around
  | { type: 'move'; card: CardId; to: ZoneRef; faceDown?: boolean }
  | { type: 'draw'; n?: number }
  | { type: 'draw_scene' } // the top Scene, face up, into your Scene Area
  | { type: 'reveal_top'; n: number; zone?: 'deck' | 'sceneDeck' }
  | { type: 'look_top'; n: number }
  | { type: 'shuffle'; zone: 'deck' | 'sceneDeck' }
  | { type: 'tap'; card: CardId; tapped?: boolean }
  | { type: 'flip'; card: CardId; faceDown?: boolean }
  // playing cards (helper: pays Harmony, places the card, announces it)
  | {
      type: 'play';
      card: CardId;
      slot?: number;
      target?: CardId;
      pay?: CardId[];
      costOverride?: number;
      force?: boolean;
    }
  | { type: 'attach'; card: CardId; to: CardId }
  | { type: 'create_token'; number: string; to: CardId }
  // decorations players use to run effects by hand
  | {
      type: 'add_mod';
      card: CardId;
      inspiration?: number;
      cost?: number;
      until?: 'turn' | 'contact' | 'permanent';
      source?: CardId;
      label?: string;
    }
  | { type: 'remove_mod'; card: CardId; mod: string }
  | { type: 'marker'; card: CardId; key: string; delta: number }
  | { type: 'ping'; card?: CardId; text?: string }
  | { type: 'arrow'; from: CardId; to: CardId; text?: string }
  | { type: 'roll'; sides?: number }
  | { type: 'coin' }
  // turn flow and Contact helpers
  | { type: 'next_phase' }
  // the opponent's turn to flip Scenes at the start of Contact is over (only the player who is not active)
  | { type: 'ready_contact' }
  // show cards from your hand to the opponent (the whole hand if none are named), or hide them again
  | { type: 'reveal_hand'; cards?: CardId[]; hide?: boolean }
  | { type: 'boost'; scene: CardId; target: CardId; amount: number; label?: string }
  | { type: 'resolve_lane'; lane: number }
  // `lane` is the Contact lane being settled; without one it is a plain promotion (the Main Character steps up)
  | { type: 'promote'; lane?: number; force?: boolean }
  | { type: 'intervene'; lane: number }
  // the resolution zone: show what is going off and what it targets, without moving anything
  | { type: 'resolve_start'; card: CardId; label?: string; targets?: CardId[] }
  | { type: 'resolve_target'; entry: string; target: CardId; on?: boolean }
  | { type: 'resolve_end'; entry: string }
  | { type: 'concede' };
