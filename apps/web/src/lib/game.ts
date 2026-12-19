import type { GameEvent, GameView } from '@contact/engine';
import type { ChatMessage, ServerMessage, TableInfo, UndoInfo } from '@contact/shared';

/** A batch of events from one accepted action, kept so the table can animate and write its log. */
export interface EventBatch {
  seq: number;
  by: 0 | 1;
  events: GameEvent[];
}
/** A ping or arrow: short-lived, never part of the game. `id` lets the UI remove it after its animation. */
export interface Fx {
  id: number;
  by: 0 | 1;
  events: GameEvent[];
}

export interface GameSlice {
  seq: number;
  view: GameView;
  chat: ChatMessage[];
  undo: UndoInfo | null;
  history: EventBatch[];
  fx: Fx[];
}

export interface ClientState {
  user: { id: string; username: string } | null;
  table: TableInfo | null;
  /** True once the server has told us where we sit on this connection (so "no table" really means no table). */
  synced: boolean;
  game: GameSlice | null;
  error: { code: string; message: string; at: number } | null;
  /** Set when an update arrived out of order: the socket layer should ask the server for a fresh snapshot. */
  needsSync: boolean;
}

export const initialClient: ClientState = {
  user: null,
  table: null,
  synced: false,
  game: null,
  error: null,
  needsSync: false,
};

export const MAX_HISTORY = 300;
export const MAX_CHAT = 200;
export const MAX_FX = 24;
let fxId = 1;

/** Pure: folds one server message into the client state. */
export function applyMessage(s: ClientState, m: ServerMessage, now = Date.now()): ClientState {
  switch (m.t) {
    case 'hello':
      return { ...s, user: m.user };
    case 'table.state':
      // leaving the table or going back to the lobby (rematch) ends the game view
      return {
        ...s,
        table: m.table,
        synced: true,
        game: !m.table || m.table.phase === 'lobby' ? null : s.game,
      };
    case 'game.snapshot':
      return {
        ...s,
        needsSync: false,
        game: { seq: m.seq, view: m.view, chat: m.chat, undo: m.undo, history: [], fx: [] },
      };
    case 'game.update': {
      if (!s.game) return { ...s, needsSync: true };
      if (m.seq <= s.game.seq) return s; // an old or duplicate update
      if (m.seq !== s.game.seq + 1) return { ...s, needsSync: true }; // we missed one: resync, keep showing the old state
      const history = [...s.game.history, { seq: m.seq, by: m.by, events: m.events }].slice(-MAX_HISTORY);
      return { ...s, game: { ...s.game, seq: m.seq, view: m.view, history } };
    }
    case 'game.fx':
      return s.game
        ? {
            ...s,
            game: {
              ...s.game,
              fx: [...s.game.fx, { id: fxId++, by: m.by, events: m.events }].slice(-MAX_FX),
            },
          }
        : s;
    case 'undo.pending':
      return s.game ? { ...s, game: { ...s.game, undo: m.undo } } : s;
    case 'undo.done':
      return s.game ? { ...s, game: { ...s.game, undo: null } } : s;
    case 'chat':
      return s.game ? { ...s, game: { ...s.game, chat: [...s.game.chat, m.message].slice(-MAX_CHAT) } } : s;
    case 'presence':
      return s; // table.state is re-sent on every connection change and already carries it
    case 'error':
      return { ...s, error: { code: m.code, message: m.message, at: now } };
  }
}

export const dropFx = (s: ClientState, id: number): ClientState =>
  s.game ? { ...s, game: { ...s.game, fx: s.game.fx.filter((f) => f.id !== id) } } : s;

/** Human wording for the server's error codes (the server also sends a message, but these are friendlier). */
export function errorText(code: string, fallback: string): string {
  const t: Record<string, string> = {
    'no-such-table': 'There is no table with that code.',
    'table-full': 'That table is already full.',
    'table-started': 'That game has already started.',
    'deck-invalid': 'That deck is not legal yet. Open it in the builder to see what to fix.',
    'already-seated': 'You are already at a table. Leave it first.',
    'rate-limited': 'Slow down a little.',
  };
  return t[code] ?? fallback;
}
