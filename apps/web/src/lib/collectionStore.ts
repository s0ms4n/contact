import { create } from 'zustand';
import { api } from './api';
import { MAX_COPIES, type Owned, type OwnedMap } from './collection';

interface CollectionState {
  mine: OwnedMap;
  loaded: boolean;
  load(): Promise<void>;
  /** Optimistic: the screen updates at once, the server write is debounced per card, and a failure reloads the truth. */
  set(number: string, next: Owned): void;
  importEntries(
    mode: 'set' | 'add',
    entries: { number: string; qty: number; foilQty: number }[],
  ): Promise<{ applied: number; unknown: string[]; unknownCount: number }>;
  reset(): void;
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();
/** Edits that are waiting out the debounce. They are written immediately if the page is hidden or closed. */
const pending = new Map<string, Owned>();

const write = (number: string, v: Owned, keepalive = false) =>
  fetch(`/api/collection/${encodeURIComponent(number)}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(v),
    credentials: 'same-origin',
    keepalive, // lets the request finish even while the page is going away
  });

if (typeof document !== 'undefined') {
  const flush = () => {
    for (const [n, v] of pending) void write(n, v, true).catch(() => {});
    for (const t of timers.values()) clearTimeout(t);
    pending.clear();
    timers.clear();
  };
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
  window.addEventListener('pagehide', flush);
}
const clamp = (n: number) => Math.max(0, Math.min(MAX_COPIES, Math.trunc(n) || 0));
const toMap = (entries: { number: string; qty: number; foilQty: number }[]) =>
  new Map<string, Owned>(entries.map((e) => [e.number, { qty: e.qty, foilQty: e.foilQty }]));

export const useCollection = create<CollectionState>((set, get) => ({
  mine: new Map(),
  loaded: false,
  async load() {
    const r = await api<{ entries: { number: string; qty: number; foilQty: number }[] }>('/api/collection');
    set({ mine: toMap(r.entries), loaded: true });
  },
  set(number, next) {
    const v = { qty: clamp(next.qty), foilQty: clamp(next.foilQty) };
    const m = new Map(get().mine);
    if (v.qty === 0 && v.foilQty === 0) m.delete(number);
    else m.set(number, v);
    set({ mine: m });
    clearTimeout(timers.get(number));
    pending.set(number, v);
    timers.set(
      number,
      setTimeout(() => {
        timers.delete(number);
        pending.delete(number);
        write(number, v).then(
          (r) => !r.ok && void get().load(),
          () => void get().load(),
        );
      }, 350),
    );
  },
  async importEntries(mode, entries) {
    const r = await api<{ applied: number; unknown: string[]; unknownCount: number }>(
      '/api/collection/import',
      { body: { mode, entries } },
    );
    await get().load();
    return r;
  },
  reset: () => set({ mine: new Map(), loaded: false }),
}));

export async function loadUserCollection(username: string) {
  const r = await api<{
    username: string;
    visibility: string;
    entries: { number: string; qty: number; foilQty: number }[];
  }>(`/api/users/${encodeURIComponent(username)}/collection`);
  return { username: r.username, owned: toMap(r.entries) as OwnedMap };
}
