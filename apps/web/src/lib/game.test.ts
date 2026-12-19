import type { GameView } from '@contact/engine';
import type { ServerMessage, TableInfo } from '@contact/shared';
import { describe, expect, it } from 'vitest';
import { applyMessage, dropFx, initialClient, MAX_HISTORY, type ClientState } from './game';

const view = (n: number) => ({ viewer: 0, n }) as unknown as GameView;
const table = (phase: TableInfo['phase']): TableInfo => ({
  code: 'ABCDE',
  phase,
  seats: [{ username: 'a', deckName: null, ready: false, connected: true }, null],
  you: 0,
});
const snap = (seq: number): ServerMessage => ({
  t: 'game.snapshot',
  seq,
  view: view(seq),
  chat: [],
  undo: null,
});
const update = (seq: number): ServerMessage => ({
  t: 'game.update',
  seq,
  by: 1,
  events: [],
  warnings: [],
  view: view(seq),
});
const run = (...ms: ServerMessage[]) => ms.reduce<ClientState>((s, m) => applyMessage(s, m), initialClient);

describe('client state', () => {
  it('takes the table and the snapshot, and drops the game when you leave or rematch', () => {
    let s = run({ t: 'table.state', table: table('playing') }, snap(5));
    expect(s.synced).toBe(true);
    expect(s.game?.seq).toBe(5);
    s = applyMessage(s, { t: 'table.state', table: table('over') });
    expect(s.game?.seq).toBe(5); // the finished game stays on screen
    s = applyMessage(s, { t: 'table.state', table: table('lobby') });
    expect(s.game).toBeNull();
    s = run({ t: 'table.state', table: table('playing') }, snap(1), { t: 'table.state', table: null });
    expect(s.game).toBeNull();
  });

  it('applies consecutive updates, ignores old ones, and asks for a resync after a gap', () => {
    let s = run(snap(1), update(2), update(3));
    expect(s.game?.seq).toBe(3);
    expect(s.game?.history.map((h) => h.seq)).toEqual([2, 3]);
    expect(applyMessage(s, update(3))).toBe(s); // duplicate
    expect(applyMessage(s, update(2))).toBe(s); // old
    const gap = applyMessage(s, update(7));
    expect(gap.needsSync).toBe(true);
    expect(gap.game?.seq).toBe(3); // still showing the last good state
    expect(applyMessage(gap, snap(7)).needsSync).toBe(false);
    expect(applyMessage(initialClient, update(2)).needsSync).toBe(true); // an update with no snapshot yet
  });

  it('caps the event history', () => {
    let s = run(snap(0));
    for (let i = 1; i <= MAX_HISTORY + 20; i++) s = applyMessage(s, update(i));
    expect(s.game!.history).toHaveLength(MAX_HISTORY);
    expect(s.game!.history.at(-1)!.seq).toBe(MAX_HISTORY + 20);
  });

  it('keeps pings and arrows apart from the game, and removes them on request', () => {
    let s = run(snap(1), { t: 'game.fx', by: 1, events: [] }, { t: 'game.fx', by: 0, events: [] });
    expect(s.game!.fx).toHaveLength(2);
    expect(s.game!.seq).toBe(1); // fx never advance the sequence
    s = dropFx(s, s.game!.fx[0]!.id);
    expect(s.game!.fx).toHaveLength(1);
  });

  it('tracks undo requests and chat, and records errors', () => {
    let s = run(
      snap(1),
      { t: 'undo.pending', undo: { by: 1, steps: 2 } },
      { t: 'chat', message: { from: 'b', text: 'hi', at: 1 } },
    );
    expect(s.game!.undo).toEqual({ by: 1, steps: 2 });
    expect(s.game!.chat.map((c) => c.text)).toEqual(['hi']);
    s = applyMessage(s, { t: 'undo.done', accepted: false });
    expect(s.game!.undo).toBeNull();
    s = applyMessage(s, { t: 'error', code: 'table-full', message: 'full' }, 99);
    expect(s.error).toEqual({ code: 'table-full', message: 'full', at: 99 });
  });
});
