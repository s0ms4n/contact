import type { Action, Warning } from '@contact/engine';
import type { ClientMessage, ServerMessage } from '@contact/shared';
import { create } from 'zustand';
import { applyMessage, dropFx, initialClient, type ClientState } from './game';

export type SocketStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'denied';

interface SocketStore extends ClientState {
  status: SocketStatus;
  connect(): void;
  disconnect(): void;
  send(m: ClientMessage): boolean;
  /** Sends a game action and resolves with the rule warnings, or rejects with the server's error code. */
  act(action: Action): Promise<Warning[]>;
  dismissError(): void;
  removeFx(id: number): void;
}

let ws: WebSocket | null = null;
let attempt = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let wanted = false;
let syncAsked = false;
let reqSeq = 1;
const pending = new Map<string, { resolve(w: Warning[]): void; reject(e: Error): void }>();

const url = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
/** 0.5 s, 1 s, 2 s … capped at 10 s, with a little jitter so two tabs do not retry in lock step. */
export const backoff = (n: number, rnd = Math.random()) => Math.min(10_000, 500 * 2 ** n) * (0.8 + rnd * 0.4);

export const useSocket = create<SocketStore>((set, get) => {
  const open = () => {
    clearTimeout(timer);
    if (!wanted || (ws && ws.readyState <= WebSocket.OPEN)) return;
    set({ status: attempt === 0 ? 'connecting' : 'reconnecting' });
    const sock = new WebSocket(url());
    ws = sock;
    sock.onopen = () => {
      // not `attempt = 0` here: a server that accepts and immediately drops us must not reset the backoff
      syncAsked = false;
      set({ status: 'open', synced: false });
    };
    sock.onmessage = (ev) => {
      let m: ServerMessage;
      try {
        m = JSON.parse(String(ev.data)) as ServerMessage;
      } catch {
        return;
      }
      if (m.t === 'hello') attempt = 0; // the server answered: this connection is healthy
      set((s) => applyMessage(s, m));
      if (m.t === 'game.snapshot') syncAsked = false;
      if (m.t === 'game.update' && m.reqId) {
        pending.get(m.reqId)?.resolve(m.warnings);
        pending.delete(m.reqId);
      }
      if (m.t === 'error' && m.reqId) {
        pending.get(m.reqId)?.reject(new Error(m.code));
        pending.delete(m.reqId);
      }
      if (get().needsSync && !syncAsked) {
        syncAsked = true;
        get().send({ t: 'sync' });
      }
    };
    sock.onclose = (ev) => {
      if (ws === sock) ws = null;
      for (const p of pending.values()) p.reject(new Error('disconnected'));
      pending.clear();
      if (!wanted) return;
      if (ev.code === 4401) return void set({ status: 'denied' }); // not signed in: retrying will not help
      const delay = Math.max(ev.code === 4429 ? 5000 : 0, backoff(attempt++));
      set({ status: 'reconnecting' });
      timer = setTimeout(open, delay);
    };
    sock.onerror = () => {}; // onclose follows and does the work
  };

  if (typeof document !== 'undefined') {
    // coming back to a tab: do not wait out the backoff
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && wanted && !ws) {
        attempt = 0;
        open();
      }
    });
    window.addEventListener('online', () => wanted && !ws && ((attempt = 0), open()));
  }

  return {
    ...initialClient,
    status: 'idle',
    connect() {
      wanted = true;
      open();
    },
    disconnect() {
      wanted = false;
      clearTimeout(timer);
      attempt = 0;
      ws?.close(1000);
      ws = null;
      set({ ...initialClient, status: 'idle' });
    },
    send(m) {
      if (ws?.readyState !== WebSocket.OPEN) return false;
      ws.send(JSON.stringify(m));
      return true;
    },
    act(action) {
      const reqId = `r${reqSeq++}`;
      return new Promise((resolve, reject) => {
        pending.set(reqId, { resolve, reject });
        if (!get().send({ t: 'game.action', action, reqId })) {
          pending.delete(reqId);
          reject(new Error('disconnected'));
        }
      });
    },
    dismissError: () => set({ error: null }),
    removeFx: (id) => set((s) => dropFx(s, id)),
  };
});

// Tests drive and inspect the socket through this handle. Production builds only expose it when the browser has
// localStorage['contact.debug'] = '1' (the browser tests set it), so players never see it.
if (typeof window !== 'undefined' && (import.meta.env.DEV || localStorage.getItem('contact.debug') === '1'))
  (window as unknown as { __contact?: unknown }).__contact = { socket: useSocket };
