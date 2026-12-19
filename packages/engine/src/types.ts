// Core data types for the MLP TCG rules engine. Pure data, no I/O.
// Rule numbers in comments refer to docs/RULES-DIGEST.md (and the official PDF).

export type CardType = 'character' | 'event' | 'item' | 'scene' | 'main_character' | 'story' | 'token';

export type Trigger =
  'appear' | 'farewell' | 'preplan' | 'passive' | 'activated' | 'static' | 'inspire' | 'story';

/** Static card definition, as imported by the admin importer. */
export interface CardDef {
  /** Unique printing number, e.g. BP01-CR01. Art/Shining variants have their own number. */
  number: string;
  /** Identity for the 4-copy limit: all variants of a card share it (102.1.1). Defaults to `number`. */
  copyKey?: string;
  name: string;
  type: CardType;
  set: string;
  rarity?: string;
  /** Harmony cost (characters, events, items). */
  cost?: number;
  /** Base Inspiration (characters). */
  inspiration?: number;
  keywords: string[];
  text: string;
  /** Scenes only: may appear in any quantity in the Scene Deck (102.1.2). */
  everyday?: boolean;
  /** Stories only: stage 1-4 and shared main title (102.1.3, 206). */
  stage?: 1 | 2 | 3 | 4;
  storyTitle?: string;
  artPath?: string;
  /** Where the image can be fetched from (cached by the server at runtime, never bundled). */
  artSource?: string;
  status?: 'released' | 'upcoming' | 'chinese-exclusive';
  /** Set when this printing is a variant, e.g. 'art'. */
  variant?: string;
  errata?: string;
  /** Effects the engine can execute; missing means "manual" resolution. */
  effects?: EffectDef[];
}

export interface EffectDef {
  trigger: Trigger;
  /** Declarative ops; filled in by the effect DSL (milestone M5). */
  ops?: unknown[];
  /** Printed text of this effect, used for the manual fallback. */
  text: string;
}

export type Phase = 'start' | 'main' | 'exchange' | 'end';
export type PlayerId = 0 | 1;

/** One physical card in a game. */
export interface CardInstance {
  id: string;
  number: string;
  owner: PlayerId;
  tapped: boolean;
  /** Scenes: flipped scenes can't Inspire again but can still tap (204). */
  flipped: boolean;
  /** Item attached to this character (203). */
  attachedItem?: string;
}

export const ADVENTURE_SPACES = 3; // 303.0.0
export const MAIN_DECK_SIZE = 50; // 102.0.0
export const SCENE_DECK_SIZE = 15;
export const STORY_COUNT = 4;
export const STARTING_HAND = 5; // 103.4.0
export const MAX_HAND_END_OF_TURN = 10; // 405.2.0
export const MAX_COPIES = 4; // 102.1.0
