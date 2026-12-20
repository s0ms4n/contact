import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { ServerMessage } from '@contact/shared';
import { buildApp } from './app.js';
import type { Config } from './config.js';
import { createDb, type Db } from './db/index.js';

const cfg: Config = {
  port: 0,
  host: '127.0.0.1',
  databaseUrl: 'memory://',
  signup: 'open',
  secureCookies: false,
  cardDataDir: '',
  artDir: '',
  artSync: 'off',
  artDelayMs: 250,
  artHosts: [],
  webDir: '',
  tableSaveDelayMs: 10,
};

type App = Awaited<ReturnType<typeof buildApp>>;
let app: App;
let db: Db;
let close: () => Promise<void>;
let base = '';

// ---------------------------------------------------------------- helpers

async function http(path: string, method: string, body: unknown, cookie?: string) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return {
    status: res.status,
    json: (await res.json().catch(() => null)) as any,
    cookie: (res.headers.get('set-cookie') ?? '').split(';')[0]!,
  };
}

class Client {
  msgs: ServerMessage[] = [];
  private waiters: { pred: (m: ServerMessage) => boolean; resolve: (m: ServerMessage) => void }[] = [];
  ws: WebSocket;
  closeCode: Promise<number>;
  constructor(cookie?: string) {
    this.ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: cookie ? { cookie } : {} });
    this.ws.on('message', (raw) => {
      const m = JSON.parse(raw.toString()) as ServerMessage;
      this.msgs.push(m);
      const i = this.waiters.findIndex((w) => w.pred(m));
      if (i >= 0) {
        this.msgs.pop(); // delivered to a waiter, so it is consumed
        this.waiters.splice(i, 1)[0]!.resolve(m);
      }
    });
    this.closeCode = new Promise((r) => this.ws.on('close', (c) => r(c)));
  }
  open() {
    return new Promise<void>((r, j) => (this.ws.on('open', () => r()), this.ws.on('error', j)));
  }
  send(m: unknown) {
    this.ws.send(JSON.stringify(m));
  }
  /** Resolves with the next message (already received or future) matching `pred`, consuming it. */
  next<T extends ServerMessage['t']>(
    t: T,
    pred: (m: Extract<ServerMessage, { t: T }>) => boolean = () => true,
    ms = 3000,
  ) {
    const test = (m: ServerMessage) => m.t === t && pred(m as never);
    const i = this.msgs.findIndex(test);
    if (i >= 0) return Promise.resolve(this.msgs.splice(i, 1)[0] as Extract<ServerMessage, { t: T }>);
    return new Promise<Extract<ServerMessage, { t: T }>>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`timed out waiting for ${t}; got ${this.msgs.map((m) => m.t).join(',')}`)),
        ms,
      );
      this.waiters.push({ pred: test, resolve: (m) => (clearTimeout(timer), resolve(m as never)) });
    });
  }
  async quiet(ms = 80) {
    await new Promise((r) => setTimeout(r, ms));
  }
  close() {
    this.ws.close();
  }
}

const card = (number: string, type: string, x: object = {}) => ({
  number,
  name: number,
  type,
  set: 'T',
  ...x,
});
const FIXTURE = (() => {
  const cards: object[] = [];
  const main: string[] = [];
  for (let i = 0; i < 13; i++) {
    cards.push(card(`C${i}`, 'character', { cost: 1, inspiration: 2 + (i % 3) }));
    for (let k = 0; k < (i === 12 ? 2 : 4); k++) main.push(`C${i}`);
  }
  const scene: string[] = [];
  for (let i = 0; i < 15; i++) {
    cards.push(card(`S${i}`, 'scene'));
    scene.push(`S${i}`);
  }
  const story: string[] = [];
  for (let st = 1; st <= 4; st++) {
    cards.push(card(`ST${st}`, 'story', { stage: st, storyTitle: 'Q' }));
    story.push(`ST${st}`);
  }
  cards.push(card('MC', 'main_character'));
  return { cards, list: { mainCharacter: 'MC', main, scene, story } };
})();

interface Player {
  cookie: string;
  id: string;
  deckId: string;
  c: Client;
}
async function player(name: string): Promise<Player> {
  const r = await http('/api/auth/register', 'POST', { username: name, password: 'password123' });
  expect(r.status).toBe(201);
  const deck = await http('/api/decks', 'POST', { name: `${name}'s deck`, list: FIXTURE.list }, r.cookie);
  expect(deck.json.valid).toBe(true);
  const c = new Client(r.cookie);
  await c.open();
  await c.next('hello');
  await c.next('table.state');
  return { cookie: r.cookie, id: r.json.id, deckId: deck.json.id, c };
}

/** Two players at a started game, both past the mulligan step. */
async function startedGame(a: string, b: string) {
  const A = await player(a);
  const B = await player(b);
  A.c.send({ t: 'table.create' });
  const st = await A.c.next('table.state', (m) => !!m.table);
  B.c.send({ t: 'table.join', code: st.table!.code });
  await B.c.next('table.state', (m) => m.table?.seats[1]?.username === b);
  for (const P of [A, B]) {
    P.c.send({ t: 'table.deck', deckId: P.deckId });
    P.c.send({ t: 'table.ready', ready: true });
  }
  const sa = await A.c.next('game.snapshot');
  const sb = await B.c.next('game.snapshot');
  // the winner of the opening roll chooses to go first themselves, then both keep their hands
  const chooser = sa.view.opening!.chooser;
  [A, B][chooser]!.c.send({ t: 'game.action', action: { type: 'choose_first', first: chooser } });
  for (const P of [A, B]) P.c.send({ t: 'game.action', action: { type: 'keep' } });
  const pa = await A.c.next('game.update', (m) => m.view.status === 'playing');
  const pb = await B.c.next('game.update', (m) => m.view.status === 'playing');
  const first = (await Promise.resolve(sa.view.first)) as 0 | 1;
  return { A, B, sa, sb, pa, pb, code: st.table!.code, first, players: [A, B] as const };
}

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  const d = await createDb('memory://');
  db = d.db;
  close = d.close;
  app = await buildApp(db, cfg);
  await app.listen({ port: 0, host: '127.0.0.1' });
  base = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
  // the first account is the admin; it loads the fixture cards once for every test
  const admin = await http('/api/auth/register', 'POST', { username: 'root', password: 'password123' });
  const imp = await http('/api/admin/cards/import', 'POST', { set: 'T', cards: FIXTURE.cards }, admin.cookie);
  expect(imp.json.imported).toBe(FIXTURE.cards.length);
});
afterAll(async () => {
  await app.close();
  await close();
});

// ---------------------------------------------------------------- tests

describe('websocket', () => {
  it('rejects connections without a session', async () => {
    const c = new Client();
    c.ws.on('error', () => {});
    expect(await c.closeCode).toBe(4401);
  });

  it('runs a lobby into a game and hides secret information from each side', async () => {
    const g = await startedGame('alice', 'bob');
    expect(g.sa.view.status).toBe('setup'); // the mulligan window, before anyone keeps
    const [mine, theirs] = [g.sa.view.players[0], g.sa.view.players[1]];
    expect(mine.hand).toHaveLength(5);
    expect(mine.hand.every((id) => id !== '?')).toBe(true); // alice sees her own hand
    expect(theirs.hand.every((id) => id === '?')).toBe(true); // but not bob's
    expect(mine.plans.every((id) => id === null)).toBe(true); // Plans are only placed once both players keep
    expect(g.sb.view.players[1].hand.every((id) => id !== '?')).toBe(true);
    expect(JSON.stringify(g.sa.view)).not.toContain('"rng"');
    // once the game starts, Plans exist and nobody can see them, not even their owner
    for (const [view, me] of [
      [g.pa.view, 0],
      [g.pb.view, 1],
    ] as const) {
      for (const p of [0, 1] as const) expect(view.players[p].plans).toEqual(['?', '?', '?', '?']);
      expect(view.viewer).toBe(me);
    }
    // the other player's cards are not in alice's card table at all
    for (const id of g.sb.view.players[1].hand) expect(g.sa.view.cards[id]).toBeUndefined();
    g.A.c.close();
    g.B.c.close();
  });

  it('applies actions for everyone, redacts hidden moves for the opponent, and reports errors to the sender', async () => {
    const g = await startedGame('carol', 'dave');
    const [mover, watcher] = g.first === 0 ? [g.A, g.B] : [g.B, g.A];
    const seat = g.first;
    mover.c.send({ t: 'game.action', action: { type: 'draw' }, reqId: 'r1' });
    const mine = await mover.c.next('game.update', (m) => m.reqId === 'r1');
    const theirs = await watcher.c.next('game.update', (m) => m.seq === mine.seq);
    expect(mine.events[0]?.card).toBeDefined(); // you see what you drew
    expect(theirs.events[0]?.card).toBeUndefined(); // they only learn that you drew
    expect(theirs.view.players[seat].hand).toHaveLength(6);
    expect(theirs.view.players[seat].hand.every((id) => id === '?')).toBe(true);
    expect(theirs.reqId).toBeUndefined();

    // can't touch the opponent's cards; the error goes only to the sender, tagged with the request id
    const foeCard = mine.view.players[seat === 0 ? 1 : 0].mainCharacter;
    mover.c.send({ t: 'game.action', action: { type: 'tap', card: foeCard }, reqId: 'r2' });
    const e = await mover.c.next('error', (m) => m.reqId === 'r2');
    expect(e.code).toBe('not-yours');
    await watcher.c.quiet();
    expect(watcher.c.msgs.filter((m) => m.t === 'error')).toHaveLength(0);

    // bad payloads never reach the engine
    mover.c.send({
      t: 'game.action',
      action: { type: 'move', card: 'x', to: { zone: 'nowhere' } },
      reqId: 'r3',
    });
    expect((await mover.c.next('error', (m) => m.reqId === 'r3')).code).toBe('bad-message');
    mover.c.ws.send('not json');
    expect((await mover.c.next('error', (m) => m.code === 'bad-json')).code).toBe('bad-json');
    g.A.c.close();
    g.B.c.close();
  });

  it('broadcasts pings and arrows as fx without changing the game', async () => {
    const g = await startedGame('erin', 'frank');
    const seq = (await Promise.resolve(g.sa.seq)) as number;
    void seq;
    g.A.c.send({
      t: 'game.action',
      action: { type: 'ping', card: g.sa.view.players[0].mainCharacter, text: 'look' },
    });
    const fx = await g.B.c.next('game.fx');
    expect(fx.events[0]).toMatchObject({ t: 'ping', text: 'look' });
    await g.A.c.next('game.fx');
    g.A.c.send({ t: 'sync' });
    const snap = await g.A.c.next('game.snapshot');
    g.B.c.send({ t: 'sync' });
    expect((await g.B.c.next('game.snapshot')).seq).toBe(snap.seq); // fx did not advance the sequence
    g.A.c.close();
    g.B.c.close();
  });

  it('taking back your own last move needs nobody’s permission', async () => {
    const g = await startedGame('gina', 'hank');
    const [mover, other] = g.first === 0 ? [g.A, g.B] : [g.B, g.A];
    const seat = g.first;
    mover.c.send({ t: 'game.action', action: { type: 'draw' } });
    const upd = await mover.c.next(
      'game.update',
      (m) => m.by === seat && m.view.players[seat].hand.length === 6,
    );
    await other.c.next('game.update', (m) => m.seq === upd.seq);
    mover.c.send({ t: 'game.undo' });
    expect((await mover.c.next('undo.done')).accepted).toBe(true);
    const snap = await mover.c.next('game.snapshot', (m) => m.seq > upd.seq);
    expect(snap.view.players[seat].hand).toHaveLength(5); // the draw is gone, with no question asked
    expect(
      (await other.c.next('game.snapshot', (m) => m.seq > upd.seq)).view.players[seat].hand,
    ).toHaveLength(5);
    // nothing is left of theirs to undo
    mover.c.send({ t: 'game.undo' });
    expect(
      (await mover.c.next('error', (m) => m.code === 'nothing-to-undo' || m.code === 'not-undoable')).code,
    ).toMatch(/nothing-to-undo|not-undoable/);
    g.A.c.close();
    g.B.c.close();
  });

  it('undo needs the opponent to agree when it would undo something they did, and can be declined', async () => {
    const g = await startedGame('gina2', 'hank2');
    const [mover, other] = g.first === 0 ? [g.A, g.B] : [g.B, g.A];
    const seat = g.first;
    mover.c.send({ t: 'game.action', action: { type: 'draw' } });
    await mover.c.next('game.update', (m) => m.by === seat && m.view.players[seat].hand.length === 6);
    other.c.send({ t: 'game.action', action: { type: 'draw' } }); // they act after me
    const theirs = await other.c.next('game.update', (m) => m.by !== seat);
    await mover.c.next('game.update', (m) => m.seq === theirs.seq);

    mover.c.send({ t: 'game.undo' });
    expect((await other.c.next('undo.pending')).undo).toMatchObject({ by: seat, steps: 2 });
    await mover.c.next('undo.pending');
    other.c.send({ t: 'game.undo.respond', accept: false });
    expect((await mover.c.next('undo.done')).accepted).toBe(false);

    mover.c.send({ t: 'game.undo' });
    await other.c.next('undo.pending');
    other.c.send({ t: 'game.undo.respond', accept: true });
    const snap = await mover.c.next('game.snapshot', (m) => m.seq > theirs.seq);
    expect(snap.view.players[seat].hand).toHaveLength(5);
    expect(snap.view.players[seat === 0 ? 1 : 0].hand).toHaveLength(5); // their draw went with it
    g.A.c.close();
    g.B.c.close();
  });

  it('lets a player reconnect to the game in progress', async () => {
    const g = await startedGame('ivy', 'jack');
    g.B.c.close();
    const gone = await g.A.c.next('presence', (m) => !m.connected);
    expect(gone.seat).toBe(1);
    const again = new Client(g.B.cookie);
    await again.open();
    await again.next('hello');
    const st = await again.next('table.state', (m) => !!m.table);
    expect(st.table).toMatchObject({ phase: 'playing', you: 1 });
    const snap = await again.next('game.snapshot');
    expect(snap.view.viewer).toBe(1);
    expect(snap.view.players[1].hand.every((id) => id !== '?')).toBe(true);
    expect((await g.A.c.next('presence', (m) => m.connected)).seat).toBe(1);
    again.close();
    g.A.c.close();
  });

  it('keeps games across a server restart by replaying the action log', async () => {
    const g = await startedGame('kate', 'liam');
    const [mover] = g.first === 0 ? [g.A, g.B] : [g.B, g.A];
    mover.c.send({ t: 'game.action', action: { type: 'draw', n: 2 } });
    await mover.c.next('game.update', (m) => m.view.players[g.first].hand.length === 7);
    await app.tables.saveAll();
    const before = app.tables.tableOf(g.A.id)!;
    const second = await buildApp(db, cfg);
    expect(await second.tables.restore()).toBeGreaterThanOrEqual(1);
    const after = second.tables.tableOf(g.A.id)!;
    expect(after.state).toEqual(before.state);
    expect(after.log).toEqual(before.log);
    expect(after.seatOf(g.B.id)).toBe(1);
    await second.close();
    g.A.c.close();
    g.B.c.close();
  });

  it('a player who leaves mid-game concedes it for good, even across a restart', async () => {
    const g = await startedGame('leaver-a', 'leaver-b');
    g.A.c.send({ t: 'table.leave' });
    await g.A.c.next('table.state', (m) => m.table === null);
    // no waiting for the debounce: the concede must already be written
    const second = await buildApp(db, cfg);
    await second.tables.restore();
    expect(second.tables.tableOf(g.A.id)).toBeFalsy(); // the leaver is not pulled back into the game
    const kept = second.tables.tableOf(g.B.id);
    if (kept) expect(kept.phase).toBe('over'); // and the game is over for the one who stayed
    await second.close();
    g.A.c.close();
    g.B.c.close();
  });

  it('tells both players when a pending undo is overtaken by a move', async () => {
    const g = await startedGame('undo-x', 'undo-y');
    const mover = g.first === 0 ? g.A : g.B;
    const other = g.first === 0 ? g.B : g.A;
    mover.c.send({ t: 'game.action', action: { type: 'draw' } });
    await mover.c.next('game.update', (m) => m.view.players[g.first].hand.length === 6);
    other.c.send({ t: 'game.action', action: { type: 'draw' } });
    await mover.c.next('game.update', (m) => m.by !== g.first);
    mover.c.send({ t: 'game.undo' });
    await other.c.next('undo.pending');
    other.c.send({ t: 'game.action', action: { type: 'ping' } });
    expect((await other.c.next('undo.done')).accepted).toBe(false);
    expect((await mover.c.next('undo.done')).accepted).toBe(false);
    g.A.c.close();
    g.B.c.close();
  });

  it('ends on concede and offers a rematch', async () => {
    const g = await startedGame('mia', 'ned');
    g.A.c.send({ t: 'game.action', action: { type: 'concede' } });
    const over = await g.B.c.next('game.update', (m) => m.view.status === 'over');
    expect(over.view.winner).toBe(1);
    expect((await g.B.c.next('table.state', (m) => m.table?.phase === 'over')).table?.phase).toBe('over');
    g.A.c.send({ t: 'game.action', action: { type: 'draw' } });
    expect((await g.A.c.next('error', (m) => m.code === 'not-playing')).code).toBe('not-playing');
    g.B.c.send({ t: 'table.rematch' });
    expect((await g.A.c.next('table.state', (m) => m.table?.phase === 'lobby')).table?.seats[0]?.ready).toBe(
      false,
    );
    g.A.c.close();
    g.B.c.close();
  });

  it("refuses another user's deck, a full table and an unknown code", async () => {
    const A = await player('olga');
    const B = await player('paul');
    const C = await player('quin');
    A.c.send({ t: 'table.create' });
    const code = (await A.c.next('table.state', (m) => !!m.table)).table!.code;
    A.c.send({ t: 'table.deck', deckId: B.deckId });
    expect((await A.c.next('error')).code).toBe('no-such-deck');
    B.c.send({ t: 'table.join', code });
    await B.c.next('table.state', (m) => !!m.table);
    C.c.send({ t: 'table.join', code });
    expect((await C.c.next('error')).code).toBe('table-full');
    C.c.send({ t: 'table.join', code: 'ZZZZZ' });
    expect((await C.c.next('error')).code).toBe('no-such-table');
    A.c.send({ t: 'game.action', action: { type: 'draw' } });
    expect((await A.c.next('error')).code).toBe('not-playing');
    for (const P of [A, B, C]) P.c.close();
  });
});

describe('resolution zone over the wire', () => {
  it('shows one card to both players, with targets, and keeps the rest of the hand hidden', async () => {
    const g = await startedGame('rosa', 'sam');
    const [mover, watcher] = g.first === 0 ? [g.A, g.B] : [g.B, g.A];
    const myView = (g.first === 0 ? g.pa : g.pb).view;
    const hand = myView.players[g.first].hand;
    const shown = hand[0]!;
    const foe = myView.players[g.first === 0 ? 1 : 0].mainCharacter;
    mover.c.send({
      t: 'game.action',
      action: { type: 'resolve_start', card: shown, label: 'Appear', targets: [foe] },
      reqId: 'rs',
    });
    const mine = await mover.c.next('game.update', (m) => m.reqId === 'rs');
    const theirs = await watcher.c.next('game.update', (m) => m.seq === mine.seq);
    expect(theirs.view.resolving).toMatchObject([{ card: shown, label: 'Appear', targets: [foe] }]);
    expect(theirs.view.cards[shown]?.number).toBeDefined(); // the opponent can read the shown card
    for (const other of hand.slice(1)) expect(theirs.view.cards[other]).toBeUndefined(); // but not the rest
    expect(theirs.view.players[g.first].hand.every((id) => id === '?')).toBe(true);
    expect(theirs.events[0]).toMatchObject({ t: 'resolve', card: shown });

    // a reconnecting opponent still sees it, and the owner can end it; the other side cannot
    watcher.c.send({
      t: 'game.action',
      action: { type: 'resolve_end', entry: theirs.view.resolving[0]!.id },
      reqId: 'bad',
    });
    expect((await watcher.c.next('error', (m) => m.reqId === 'bad')).code).toBe('not-yours');
    mover.c.send({ t: 'game.action', action: { type: 'resolve_end', entry: mine.view.resolving[0]!.id } });
    const ended = await watcher.c.next('game.update', (m) => m.view.resolving.length === 0);
    expect(ended.view.cards[shown]).toBeUndefined(); // hidden again
    g.A.c.close();
    g.B.c.close();
  });
});

describe('abuse and edge cases', () => {
  it('survives garbage: bad JSON, unknown messages, binary frames and bad fields', async () => {
    const P = await player('garbage');
    P.c.ws.send('this is not json');
    expect((await P.c.next('error')).code).toBe('bad-json');
    P.c.send({ t: 'launch.missiles' });
    expect((await P.c.next('error')).code).toBe('bad-message');
    P.c.send({ t: 'table.join' }); // missing field
    expect((await P.c.next('error')).code).toBe('bad-message');
    P.c.send({ t: 'chat', text: 'x'.repeat(501) });
    expect((await P.c.next('error')).code).toBe('bad-message');
    P.c.send({ t: 'game.action', action: { type: 'draw', n: 5 }, reqId: 'r'.repeat(41) });
    expect((await P.c.next('error')).code).toBe('bad-message');
    P.c.ws.send(Buffer.from([1, 2, 3, 4]));
    await P.c.next('error');
    P.c.send(null);
    await P.c.next('error');
    // and it still works afterwards
    P.c.send({ t: 'table.create' });
    expect((await P.c.next('table.state', (m) => !!m.table)).table?.phase).toBe('lobby');
    P.c.close();
  });

  it('closes a connection that sends a frame over the size limit', async () => {
    const P = await player('bigframe');
    P.c.ws.send(JSON.stringify({ t: 'chat', text: 'x'.repeat(70_000) }));
    expect(await P.c.closeCode).toBe(1009);
  });

  it('refuses game actions and chat from someone with no table, or before the game starts', async () => {
    const P = await player('loner');
    P.c.send({ t: 'game.action', action: { type: 'draw' }, reqId: 'a' });
    expect((await P.c.next('error', (m) => m.reqId === 'a')).code).toBe('no-table');
    P.c.send({ t: 'chat', text: 'hello?' });
    expect((await P.c.next('error')).code).toBe('no-table');
    P.c.send({ t: 'game.undo' });
    expect((await P.c.next('error')).code).toBe('no-table');
    P.c.send({ t: 'table.create' });
    await P.c.next('table.state', (m) => !!m.table);
    P.c.send({ t: 'game.action', action: { type: 'draw' }, reqId: 'b' });
    expect((await P.c.next('error', (m) => m.reqId === 'b')).code).toBe('not-playing');
    P.c.send({ t: 'table.ready', ready: true }); // no deck chosen yet
    expect(['no-deck', 'deck-required']).toContain((await P.c.next('error')).code);
    P.c.close();
  });

  it('keeps a user at one table, and strangers out of a table that is full or started', async () => {
    const g = await startedGame('seat-a', 'seat-b');
    const S = await player('stranger');
    S.c.send({ t: 'table.join', code: g.code });
    expect(['table-full', 'table-started']).toContain((await S.c.next('error')).code);
    // a seated player cannot join a different table; asking again for their own just re-sends their state
    const other = await player('other-host');
    other.c.send({ t: 'table.create' });
    const otherCode = (await other.c.next('table.state', (m) => !!m.table)).table!.code;
    g.A.c.send({ t: 'table.join', code: otherCode });
    expect((await g.A.c.next('error')).code).toBe('already-seated');
    g.A.c.send({ t: 'table.join', code: g.code.toLowerCase() });
    expect((await g.A.c.next('table.state', (m) => !!m.table)).table?.code).toBe(g.code);
    g.A.c.send({ t: 'table.create' }); // a double click or second tab: no new table, same state back
    expect((await g.A.c.next('table.state', (m) => !!m.table)).table?.code).toBe(g.code);
    other.c.close();
    // the stranger cannot touch the game by guessing
    S.c.send({ t: 'game.action', action: { type: 'concede' }, reqId: 'x' });
    expect((await S.c.next('error', (m) => m.reqId === 'x')).code).toBe('no-table');
    S.c.send({ t: 'game.undo.respond', accept: true });
    await S.c.next('error');
    for (const p of [g.A, g.B, S]) p.c.close();
  });

  it('answers a flood with rate-limit errors and then hangs up', async () => {
    const P = await player('flooder');
    for (let i = 0; i < 400; i++) P.c.send({ t: 'sync' });
    expect(await P.c.closeCode).toBe(4429);
    expect(P.c.msgs.some((m) => m.t === 'error' && m.code === 'rate-limited')).toBe(true);
    // a polite client is not affected
    const calm = await player('calm');
    for (let i = 0; i < 20; i++) calm.c.send({ t: 'sync' });
    await calm.c.quiet(200);
    expect(calm.c.msgs.some((m) => m.t === 'error' && m.code === 'rate-limited')).toBe(false);
    calm.c.close();
  });

  it('refuses to name cards you cannot see, over the wire', async () => {
    const g = await startedGame('probe-a', 'probe-b');
    const mover = g.first === 0 ? g.A : g.B;
    const watcher = g.first === 0 ? g.B : g.A;
    const myView = (await mover.c.next('game.snapshot').catch(() => null)) ?? null;
    void myView;
    // find one of the watcher's hand ids from the (server-side) state by asking for a snapshot as the watcher
    watcher.c.send({ t: 'sync' });
    const own = await watcher.c.next('game.snapshot');
    const hidden = own.view.players[own.view.viewer].hand[0]!;
    mover.c.send({ t: 'game.action', action: { type: 'tap', card: hidden }, reqId: 'p1' });
    expect((await mover.c.next('error', (m) => m.reqId === 'p1')).code).toBe('hidden-card');
    mover.c.send({ t: 'game.action', action: { type: 'ping', card: hidden }, reqId: 'p2' });
    expect((await mover.c.next('error', (m) => m.reqId === 'p2')).code).toBe('hidden-card');
    mover.c.send({ t: 'game.action', action: { type: 'arrow', from: hidden, to: hidden }, reqId: 'p3' });
    expect((await mover.c.next('error', (m) => m.reqId === 'p3')).code).toBe('hidden-card');
    g.A.c.close();
    g.B.c.close();
  });

  it('serves several tabs of one user, and only shows them gone when the last one closes', async () => {
    const g = await startedGame('tabs-a', 'tabs-b');
    const second = new Client(g.A.cookie);
    await second.open();
    await second.next('hello');
    await second.next('game.snapshot'); // the second tab lands in the same game
    g.B.c.send({ t: 'game.action', action: { type: 'ping' } });
    await g.A.c.next('game.fx');
    await second.next('game.fx'); // both tabs see everything
    g.A.c.close(); // one tab closes; the player is still connected
    await g.B.c.quiet(150);
    expect(
      g.B.c.msgs.some((m) => m.t === 'table.state' && m.table?.seats.some((s) => s && !s.connected)),
    ).toBe(false);
    second.close(); // the last tab: now the opponent is told
    const st = await g.B.c.next('table.state', (m) => !!m.table?.seats.some((s) => s && !s.connected));
    expect(st.table?.seats.filter((s) => s && !s.connected)).toHaveLength(1);
    g.B.c.close();
  });
});
