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
    timers.set(
      number,
      setTimeout(() => {
        timers.delete(number);
        api(`/api/collection/${encodeURIComponent(number)}`, { method: 'PUT', body: v }).catch(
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
