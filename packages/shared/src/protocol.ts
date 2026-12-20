import { z } from 'zod';
import type { Action, GameEvent, GameView, Warning } from '@contact/engine';

// ---------------------------------------------------------------- game actions (client -> server)

const id = z.string().min(1).max(40);
const zoneRef = z.union([
  z.object({ zone: z.enum(['deck', 'sceneDeck']), pos: z.enum(['top', 'bottom']).optional() }),
  z.object({ zone: z.enum(['hand', 'scenes', 'retirement', 'revealed', 'looking', 'removed']) }),
  z.object({ zone: z.literal('adventure'), slot: z.number().int().min(0).max(2) }),
  z.object({ zone: z.literal('plan'), stage: z.number().int().min(1).max(4) }),
]);
const until = z.enum(['turn', 'contact', 'permanent']);

export const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('choose_first'), first: z.union([z.literal(0), z.literal(1)]) }),
  z.object({ type: z.literal('mulligan') }),
  z.object({ type: z.literal('keep') }),
  z.object({ type: z.literal('move'), card: id, to: zoneRef, faceDown: z.boolean().optional() }),
  z.object({ type: z.literal('draw'), n: z.number().int().min(1).max(20).optional() }),
  z.object({ type: z.literal('draw_scene') }),
  z.object({ type: z.literal('ready_contact') }),
  z.object({
    type: z.literal('reveal_hand'),
    cards: z.array(id).max(60).optional(),
    hide: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('reveal_top'),
    n: z.number().int().min(1).max(20),
    zone: z.enum(['deck', 'sceneDeck']).optional(),
  }),
  z.object({ type: z.literal('look_top'), n: z.number().int().min(1).max(20) }),
  z.object({ type: z.literal('shuffle'), zone: z.enum(['deck', 'sceneDeck']) }),
  z.object({ type: z.literal('tap'), card: id, tapped: z.boolean().optional() }),
  z.object({ type: z.literal('flip'), card: id, faceDown: z.boolean().optional() }),
  z.object({
    type: z.literal('play'),
    card: id,
    slot: z.number().int().min(0).max(2).optional(),
    target: id.optional(),
    pay: z.array(id).max(20).optional(),
    costOverride: z.number().int().min(0).max(30).optional(),
    force: z.boolean().optional(),
  }),
  z.object({ type: z.literal('attach'), card: id, to: id }),
  z.object({ type: z.literal('create_token'), number: z.string().min(1).max(40), to: id }),
  z.object({
    type: z.literal('add_mod'),
    card: id,
    inspiration: z.number().int().min(-50).max(50).optional(),
    cost: z.number().int().min(-30).max(30).optional(),
    until: until.optional(),
    source: id.optional(),
    label: z.string().max(60).optional(),
  }),
  z.object({ type: z.literal('remove_mod'), card: id, mod: id }),
  z.object({
    type: z.literal('marker'),
    card: id,
    key: z.string().min(1).max(30),
    delta: z.number().int().min(-20).max(20),
  }),
  z.object({ type: z.literal('ping'), card: id.optional(), text: z.string().max(60).optional() }),
  z.object({ type: z.literal('arrow'), from: id, to: id, text: z.string().max(60).optional() }),
  z.object({ type: z.literal('roll'), sides: z.number().int().min(2).max(1000).optional() }),
  z.object({ type: z.literal('coin') }),
  z.object({ type: z.literal('next_phase') }),
  z.object({
    type: z.literal('boost'),
    scene: id,
    target: id,
    amount: z.number().int().min(-20).max(20),
    label: z.string().max(60).optional(),
  }),
  z.object({ type: z.literal('resolve_lane'), lane: z.number().int().min(0).max(2) }),
  z.object({
    type: z.literal('promote'),
    lane: z.number().int().min(0).max(2).optional(),
    force: z.boolean().optional(),
  }),
  z.object({ type: z.literal('intervene'), lane: z.number().int().min(0).max(2) }),
  z.object({
    type: z.literal('resolve_start'),
    card: id,
    label: z.string().max(40).optional(),
    targets: z.array(id).max(10).optional(),
  }),
  z.object({ type: z.literal('resolve_target'), entry: id, target: id, on: z.boolean().optional() }),
  z.object({ type: z.literal('resolve_end'), entry: id }),
  z.object({ type: z.literal('concede') }),
]);

/** Compile-time check: everything the schema accepts is a valid engine action. */
const _ok = (a: z.infer<typeof actionSchema>): Action => a as Action;
void _ok;

/** Actions that only decorate the table (pointing at things). They are broadcast but never logged or undone. */
export const EPHEMERAL_ACTIONS: ReadonlySet<Action['type']> = new Set(['ping', 'arrow']);

// ---------------------------------------------------------------- decks

export const deckListSchema = z.object({
  mainCharacter: z.string().min(1).max(40).nullable(),
  main: z.array(z.string().max(40)).max(120),
  scene: z.array(z.string().max(40)).max(60),
  story: z.array(z.string().max(40)).max(12),
});
export const deckInputSchema = z.object({ name: z.string().min(1).max(60), list: deckListSchema });
export type DeckInput = z.infer<typeof deckInputSchema>;

// ---------------------------------------------------------------- client -> server

export const clientMessageSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('table.create') }),
  z.object({ t: z.literal('table.join'), code: z.string().min(3).max(12) }),
  z.object({ t: z.literal('table.leave') }),
  z.object({ t: z.literal('table.deck'), deckId: z.string().uuid() }),
  z.object({ t: z.literal('table.ready'), ready: z.boolean() }),
  z.object({ t: z.literal('table.rematch') }),
  z.object({ t: z.literal('game.action'), action: actionSchema, reqId: z.string().max(40).optional() }),
  z.object({ t: z.literal('game.undo') }),
  z.object({ t: z.literal('game.undo.respond'), accept: z.boolean() }),
  z.object({ t: z.literal('chat'), text: z.string().min(1).max(500) }),
  z.object({ t: z.literal('sync') }),
]);
export type ClientMessage = z.infer<typeof clientMessageSchema>;

// ---------------------------------------------------------------- server -> client

export interface SeatInfo {
  username: string;
  deckName: string | null;
  ready: boolean;
  connected: boolean;
}
export interface TableInfo {
  code: string;
  phase: 'lobby' | 'playing' | 'over';
  seats: [SeatInfo | null, SeatInfo | null];
  /** Which seat (and engine player id) you hold; null for a non-participant. */
  you: 0 | 1;
}
export interface ChatMessage {
  from: string;
  text: string;
  at: number;
}
export interface UndoInfo {
  /** The player asking to rewind. */
  by: 0 | 1;
  /** How many actions would be reverted, including any the opponent made since. */
  steps: number;
}

export type ServerMessage =
  | { t: 'hello'; user: { id: string; username: string } }
  | { t: 'table.state'; table: TableInfo | null }
  | { t: 'game.snapshot'; seq: number; view: GameView; chat: ChatMessage[]; undo: UndoInfo | null }
  /** `events` are already redacted for you. `warnings` are only sent to whoever acted. */
  | {
      t: 'game.update';
      seq: number;
      by: 0 | 1;
      events: GameEvent[];
      warnings: Warning[];
      view: GameView;
      reqId?: string;
    }
  /** Pings and arrows: shown briefly, never part of the game state. */
  | { t: 'game.fx'; by: 0 | 1; events: GameEvent[] }
  | { t: 'undo.pending'; undo: UndoInfo }
  | { t: 'undo.done'; accepted: boolean }
  | { t: 'chat'; message: ChatMessage }
  | { t: 'presence'; seat: 0 | 1; connected: boolean }
  | { t: 'error'; code: string; message: string; reqId?: string; issues?: unknown };
