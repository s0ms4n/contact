import { randomInt } from 'node:crypto';
import { eq } from 'drizzle-orm';
import {
  EngineError,
  apply,
  createGame,
  redactEvents,
  validateDeck,
  viewFor,
  type Action,
  type CardDef,
  type DeckList,
  type GameState,
} from '@contact/engine';
import {
  EPHEMERAL_ACTIONS,
  type ChatMessage,
  type ClientMessage,
  type ServerMessage,
  type TableInfo,
  type UndoInfo,
} from '@contact/shared';
import { loadDeck } from './decks.js';
import { schema, type Db } from './db/index.js';

type Seat = 0 | 1;
interface SeatData {
  userId: string;
  username: string;
  deckName: string | null;
  deck: DeckList | null;
  ready: boolean;
}
interface LogEntry {
  p: Seat;
  a: Action;
}
export interface Conn {
  userId: string;
  send(msg: ServerMessage): void;
}

const HISTORY_CAP = 60;
const UNDO_TIMEOUT_MS = 30_000;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const other = (s: Seat): Seat => (s === 0 ? 1 : 0);

class UserError extends Error {
  constructor(
    public code: string,
    message?: string,
    public issues?: unknown,
  ) {
    super(message ?? code);
  }
}

/** One table: a lobby that becomes a game, with its action log, undo and chat. */
export class Table {
  phase: 'lobby' | 'playing' | 'over' = 'lobby';
  seats: [SeatData | null, SeatData | null] = [null, null];
  state: GameState | null = null;
  seed = 0;
  gameId: string | null = null;
  log: LogEntry[] = [];
  /** history[k] is the state before log[historyBase + k]; capped so long games stay cheap. */
  history: GameState[] = [];
  historyBase = 0;
  seq = 0;
  chat: ChatMessage[] = [];
  undo: (UndoInfo & { timer: NodeJS.Timeout }) | null = null;
  dirty = false;

  constructor(
    public code: string,
    private mgr: TableManager,
  ) {}

  seatOf(userId: string): Seat | null {
    return this.seats[0]?.userId === userId ? 0 : this.seats[1]?.userId === userId ? 1 : null;
  }

  info(seat: Seat): TableInfo {
    const s = (i: Seat) => {
      const d = this.seats[i];
      return d
        ? {
            username: d.username,
            deckName: d.deckName,
            ready: d.ready,
            connected: this.mgr.isConnected(d.userId),
          }
        : null;
    };
    return { code: this.code, phase: this.phase, seats: [s(0), s(1)], you: seat };
  }

  send(seat: Seat, msg: ServerMessage) {
    const d = this.seats[seat];
    if (d) this.mgr.sendToUser(d.userId, msg);
  }
  both(f: (seat: Seat) => ServerMessage) {
    for (const s of [0, 1] as const) this.send(s, f(s));
  }
  pushInfo() {
    this.both((s) => ({ t: 'table.state', table: this.info(s) }));
  }

  snapshot(seat: Seat): ServerMessage | null {
    if (!this.state) return null;
    return {
      t: 'game.snapshot',
      seq: this.seq,
      view: viewFor(this.state, seat),
      chat: this.chat,
      undo: this.undo ? { by: this.undo.by, steps: this.undo.steps } : null,
    };
  }

  // ------------------------------------------------------------ lobby

  setDeck(seat: Seat, name: string, deck: DeckList) {
    if (this.phase !== 'lobby') throw new UserError('not-lobby', 'The game has already started');
    const d = this.seats[seat]!;
    d.deckName = name;
    d.deck = deck;
    d.ready = false;
    this.pushInfo();
  }

  setReady(seat: Seat, ready: boolean) {
    if (this.phase !== 'lobby') throw new UserError('not-lobby', 'The game has already started');
    const d = this.seats[seat]!;
    if (ready && !d.deck) throw new UserError('no-deck', 'Choose a deck first');
    d.ready = ready;
    const [a, b] = this.seats;
    if (a?.ready && b?.ready) this.start();
    else this.pushInfo();
  }

  private start() {
    const [a, b] = this.seats;
    this.seed = randomInt(0, 2 ** 31);
    this.state = createGame(this.mgr.ctx(), [a!.deck!, b!.deck!], this.seed).state;
    this.log = [];
    this.history = [];
    this.historyBase = 0;
    this.seq = 0;
    this.undo = null;
    this.phase = 'playing';
    this.gameId = null;
    this.mgr.created(this);
    this.pushInfo();
    for (const s of [0, 1] as const) {
      const snap = this.snapshot(s);
      if (snap) this.send(s, snap);
    }
  }

  rematch() {
    if (this.phase !== 'over') throw new UserError('not-over', 'The game is not over');
    this.phase = 'lobby';
    this.state = null;
    this.log = [];
    this.history = [];
    for (const d of this.seats) if (d) d.ready = false;
    this.pushInfo();
  }

  // ------------------------------------------------------------ playing

  act(seat: Seat, action: Action, reqId?: string) {
    if (this.phase !== 'playing' || !this.state)
      throw new UserError('not-playing', 'There is no game in progress');
    this.cancelUndo(true); // any move overtakes a pending undo request; tell both screens
    const res = apply(this.mgr.ctx(), this.state, seat, action);
    if (EPHEMERAL_ACTIONS.has(action.type)) {
      this.both(() => ({ t: 'game.fx', by: seat, events: res.events }));
      return;
    }
    this.history.push(this.state);
    this.log.push({ p: seat, a: action });
    if (this.history.length > HISTORY_CAP) {
      this.history.shift();
      this.historyBase++;
    }
    this.state = res.state;
    this.seq++;
    this.both((s) => ({
      t: 'game.update',
      seq: this.seq,
      by: seat,
      events: redactEvents(res.events, s),
      warnings: s === seat ? res.warnings : [],
      view: viewFor(res.state, s),
      reqId: s === seat ? reqId : undefined,
    }));
    if (res.state.status === 'over') {
      this.phase = 'over';
      this.pushInfo();
    }
    this.mgr.changed(this);
  }

  // ------------------------------------------------------------ undo (the opponent agrees only if it undoes their move)

  requestUndo(seat: Seat) {
    if (this.phase !== 'playing') throw new UserError('not-playing', 'There is no game in progress');
    if (this.undo) throw new UserError('undo-pending', 'An undo request is already open');
    let i = -1;
    for (let k = this.log.length - 1; k >= 0; k--)
      if (this.log[k]!.p === seat) {
        i = k;
        break;
      }
    if (i < 0) throw new UserError('nothing-to-undo', 'You have not done anything yet');
    const t = this.log[i]!.a.type;
    if (t === 'mulligan' || t === 'keep' || t === 'choose_first')
      throw new UserError('not-undoable', 'Setup choices cannot be undone');
    if (i < this.historyBase) throw new UserError('too-old', 'That action is too far back to undo');
    const info = { by: seat, steps: this.log.length - i };
    // Taking back only your own last move needs nobody's permission; if the opponent has acted since, it would
    // undo their move too, and they have to agree.
    if (info.steps === 1) {
      this.rewind(info.steps);
      return;
    }
    const timer = setTimeout(() => this.cancelUndo(true), UNDO_TIMEOUT_MS);
    timer.unref?.();
    this.undo = { ...info, timer };
    this.both(() => ({ t: 'undo.pending', undo: info }));
  }

  respondUndo(seat: Seat, accept: boolean) {
    const u = this.undo;
    if (!u) throw new UserError('no-undo', 'There is nothing to respond to');
    if (u.by === seat) throw new UserError('own-undo', 'Your opponent has to answer');
    clearTimeout(u.timer);
    this.undo = null;
    if (!accept) {
      this.both(() => ({ t: 'undo.done', accepted: false }));
      return;
    }
    this.rewind(u.steps);
  }

  /** Puts the game back `steps` logged actions, and brings both screens up to date. */
  private rewind(steps: number) {
    const i = this.log.length - steps;
    this.state = this.history[i - this.historyBase]!;
    this.log.length = i;
    this.history.length = i - this.historyBase;
    this.seq++;
    this.both(() => ({ t: 'undo.done', accepted: true }));
    for (const s of [0, 1] as const) this.send(s, this.snapshot(s)!);
    this.mgr.changed(this);
  }

  private cancelUndo(notify: boolean) {
    if (!this.undo) return;
    clearTimeout(this.undo.timer);
    this.undo = null;
    if (notify) this.both(() => ({ t: 'undo.done', accepted: false }));
  }

  say(seat: Seat, text: string) {
    const msg: ChatMessage = { from: this.seats[seat]!.username, text: text.trim(), at: Date.now() };
    if (!msg.text) return;
    this.chat.push(msg);
    if (this.chat.length > 100) this.chat.shift();
    this.both(() => ({ t: 'chat', message: msg }));
  }

  close() {
    this.cancelUndo(false);
  }
}

// ==================================================================== manager

export class TableManager {
  private byCode = new Map<string, Table>();
  private byUser = new Map<string, Table>();
  private conns = new Map<string, Set<Conn>>();
  private saveTimer: NodeJS.Timeout | null = null;
  private pending = new Set<Table>();

  constructor(
    private db: Db,
    private defs: () => ReadonlyMap<string, CardDef>,
    private saveDelayMs = 400,
  ) {}

  ctx() {
    return { defs: this.defs() };
  }
  isConnected(userId: string) {
    return (this.conns.get(userId)?.size ?? 0) > 0;
  }
  sendToUser(userId: string, msg: ServerMessage) {
    for (const c of this.conns.get(userId) ?? []) c.send(msg);
  }
  tableOf(userId: string) {
    return this.byUser.get(userId) ?? null;
  }

  // ------------------------------------------------------------ connections

  connect(user: { id: string; username: string }, conn: Conn) {
    const set = this.conns.get(user.id) ?? new Set();
    set.add(conn);
    this.conns.set(user.id, set);
    conn.send({ t: 'hello', user });
    const t = this.byUser.get(user.id);
    if (!t) return conn.send({ t: 'table.state', table: null });
    this.resync(t, conn);
    if (set.size === 1) this.presence(t, user.id, true);
  }

  disconnect(user: { id: string }, conn: Conn) {
    const set = this.conns.get(user.id);
    set?.delete(conn);
    if (set && set.size === 0) {
      this.conns.delete(user.id);
      const t = this.byUser.get(user.id);
      if (t) this.presence(t, user.id, false);
    }
  }

  private presence(t: Table, userId: string, connected: boolean) {
    const seat = t.seatOf(userId);
    if (seat === null) return;
    t.send(other(seat), { t: 'presence', seat, connected });
    t.pushInfo();
  }

  private resync(t: Table, conn: Conn) {
    const seat = t.seatOf(conn.userId)!;
    conn.send({ t: 'table.state', table: t.info(seat) });
    const snap = t.snapshot(seat);
    if (snap) conn.send(snap);
  }

  // ------------------------------------------------------------ messages

  async handle(user: { id: string; username: string }, msg: ClientMessage, conn: Conn) {
    try {
      await this.dispatch(user, msg, conn);
    } catch (e) {
      const reqId = msg.t === 'game.action' ? msg.reqId : undefined;
      if (e instanceof EngineError || e instanceof UserError) {
        conn.send({
          t: 'error',
          code: e.code,
          message: e.message,
          reqId,
          issues: e instanceof UserError ? e.issues : undefined,
        });
      } else {
        conn.send({ t: 'error', code: 'internal', message: 'Something went wrong', reqId });
        throw e;
      }
    }
  }

  private async dispatch(user: { id: string; username: string }, msg: ClientMessage, conn: Conn) {
    const mine = this.byUser.get(user.id);
    const seat = mine?.seatOf(user.id) ?? null;
    switch (msg.t) {
      case 'table.create': {
        if (mine) return this.resync(mine, conn);
        const t = new Table(this.newCode(), this);
        t.seats[0] = { userId: user.id, username: user.username, deckName: null, deck: null, ready: false };
        this.byCode.set(t.code, t);
        this.byUser.set(user.id, t);
        return t.pushInfo();
      }
      case 'table.join': {
        if (mine) {
          if (mine.code === msg.code.toUpperCase()) return this.resync(mine, conn); // a second tab, or a double click
          throw new UserError('already-seated', `You are already at table ${mine.code}. Leave it first.`);
        }
        const t = this.byCode.get(msg.code.toUpperCase());
        if (!t) throw new UserError('no-such-table', 'No table with that code');
        if (t.phase !== 'lobby') throw new UserError('table-started', 'That game has already started');
        const free = t.seats[0] ? (t.seats[1] ? null : 1) : 0;
        if (free === null) throw new UserError('table-full', 'That table is full');
        t.seats[free] = {
          userId: user.id,
          username: user.username,
          deckName: null,
          deck: null,
          ready: false,
        };
        this.byUser.set(user.id, t);
        t.pushInfo();
        return;
      }
      case 'table.leave': {
        if (!mine || seat === null) return conn.send({ t: 'table.state', table: null });
        return this.leave(mine, seat, user.id);
      }
      case 'sync': {
        if (mine) this.resync(mine, conn);
        else conn.send({ t: 'table.state', table: null });
        return;
      }
    }
    if (!mine || seat === null) throw new UserError('no-table', 'Join a table first');
    switch (msg.t) {
      case 'table.deck': {
        const d = await loadDeck(this.db, user.id, msg.deckId);
        if (!d) throw new UserError('no-such-deck', 'That deck is not yours');
        const issues = validateDeck(d.list, this.defs());
        if (issues.length) throw new UserError('deck-invalid', 'That deck is not legal yet', issues);
        return mine.setDeck(seat, d.name, d.list);
      }
      case 'table.ready':
        return mine.setReady(seat, msg.ready);
      case 'table.rematch':
        return mine.rematch();
      case 'game.action':
        return mine.act(seat, msg.action as Action, msg.reqId);
      case 'game.undo':
        return mine.requestUndo(seat);
      case 'game.undo.respond':
        return mine.respondUndo(seat, msg.accept);
      case 'chat':
        return mine.say(seat, msg.text);
    }
  }

  private async leave(t: Table, seat: Seat, userId: string) {
    if (t.phase === 'playing' && t.state) {
      // Leaving a running game concedes it.
      t.act(seat, { type: 'concede' });
    }
    // Write the finished game now: once a seat is empty the debounced save skips the table, and a restart would
    // bring the game back as "playing".
    if (t.state) await this.saveAll();
    this.byUser.delete(userId);
    t.seats[seat] = null;
    this.sendToUser(userId, { t: 'table.state', table: null });
    if (!t.seats[0] && !t.seats[1]) {
      t.close();
      this.byCode.delete(t.code);
      return;
    }
    if (t.phase === 'lobby') for (const d of t.seats) if (d) d.ready = false;
    if (t.phase === 'over' && !t.seats[0] && !t.seats[1]) this.byCode.delete(t.code);
    t.pushInfo();
  }

  private newCode() {
    for (;;) {
      const c = Array.from({ length: 5 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
      if (!this.byCode.has(c)) return c;
    }
  }

  // ------------------------------------------------------------ persistence

  created(t: Table) {
    this.pending.add(t);
    void this.saveAll();
  }
  changed(t: Table) {
    this.pending.add(t);
    this.saveTimer ??= setTimeout(() => void this.saveAll(), this.saveDelayMs);
  }

  /** Write pending games to the database. Called on a short debounce, and on shutdown. */
  async saveAll() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    const tables = [...this.pending];
    this.pending.clear();
    for (const t of tables) {
      if (!t.seats[0] || !t.seats[1] || !t.state) continue;
      const seats = t.seats.map((s) => ({
        userId: s!.userId,
        username: s!.username,
        deckName: s!.deckName ?? '',
        deck: s!.deck,
      }));
      const winner = t.state.winner === null ? null : String(t.state.winner);
      const values = {
        code: t.code,
        seed: t.seed,
        seats,
        log: t.log,
        status: t.phase === 'over' ? 'over' : 'playing',
        winner,
        updatedAt: new Date(),
      };
      if (!t.gameId) {
        const [row] = await this.db.insert(schema.games).values(values).returning({ id: schema.games.id });
        t.gameId = row!.id;
      } else {
        await this.db.update(schema.games).set(values).where(eq(schema.games.id, t.gameId));
      }
    }
  }

  /** Rebuild games that were in progress when the server stopped, by replaying their action logs. */
  async restore(): Promise<number> {
    const rows = await this.db.select().from(schema.games).where(eq(schema.games.status, 'playing'));
    let n = 0;
    for (const r of rows) {
      try {
        const t = new Table(r.code, this);
        t.gameId = r.id;
        t.seed = r.seed;
        const decks = r.seats.map((s) => s.deck as DeckList) as [DeckList, DeckList];
        let st = createGame(this.ctx(), decks, r.seed).state;
        const log = r.log as LogEntry[];
        for (const [k, e] of log.entries()) {
          if (k >= log.length - HISTORY_CAP) t.history.push(st);
          else t.historyBase = k + 1;
          st = apply(this.ctx(), st, e.p, e.a).state;
        }
        t.seats = r.seats.map((s) => ({
          userId: s.userId,
          username: s.username,
          deckName: s.deckName,
          deck: s.deck as DeckList,
          ready: true,
        })) as Table['seats'];
        t.log = log;
        t.state = st;
        t.seq = log.length;
        t.phase = st.status === 'over' ? 'over' : 'playing';
        this.byCode.set(t.code, t);
        for (const s of t.seats) this.byUser.set(s!.userId, t);
        n++;
      } catch {
        await this.db.update(schema.games).set({ status: 'abandoned' }).where(eq(schema.games.id, r.id));
      }
    }
    return n;
  }

  async close() {
    await this.saveAll();
    for (const t of this.byCode.values()) t.close();
  }
}
