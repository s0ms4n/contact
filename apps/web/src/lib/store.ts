import { create } from 'zustand';
import { api, ApiError } from './api';
import { useCollection } from './collectionStore';

export interface User {
  id: string;
  username: string;
  isAdmin: boolean;
  /** True after an administrator reset the password: nothing works until a new one is chosen. */
  mustChangePassword?: boolean;
}

interface AuthState {
  user: User | null;
  loaded: boolean;
  load(): Promise<void>;
  login(username: string, password: string): Promise<void>;
  register(username: string, password: string): Promise<void>;
  logout(): Promise<void>;
}

export const useAuth = create<AuthState>((set) => ({
  user: null,
  loaded: false,
  async load() {
    try {
      const r = await api<{ user: User | null }>('/api/auth/me');
      set({ user: r.user, loaded: true });
    } catch {
      set({ loaded: true });
    }
  },
  async login(username, password) {
    useCollection.getState().reset();
    set({ user: await api<User>('/api/auth/login', { body: { username, password } }) });
  },
  async register(username, password) {
    useCollection.getState().reset();
    set({ user: await api<User>('/api/auth/register', { body: { username, password } }) });
  },
  async logout() {
    await api('/api/auth/logout', { body: {} });
    useCollection.getState().reset();
    set({ user: null });
  },
}));

/** Human-readable text for the server's error codes. */
export function errorText(e: unknown): string {
  if (!(e instanceof ApiError)) return 'Could not reach the server.';
  const t: Record<string, string> = {
    'bad-credentials': 'That username or password is not right.',
    'too-many-attempts': 'Too many tries. Wait a few minutes and try again.',
    'username-taken': 'That username is taken.',
    'signup-closed': 'Sign-ups are closed on this server.',
    'same-password': 'Pick a password different from the temporary one.',
    invalid: 'Usernames are 3-24 letters, digits, _ or -, and passwords at least 8 characters.',
  };
  return t[e.code] ?? `Something went wrong (${e.code}).`;
}

// ---- display settings (local to this browser) ----
export const CARD_SIZE = { min: 100, max: 260, step: 10, default: 140 };
interface Settings {
  holo: boolean;
  background: boolean;
  /** Minimum width in pixels of a card in the browsing grids (collection, card list, deck builder). */
  cardSize: number;
  set(p: Partial<Pick<Settings, 'holo' | 'background' | 'cardSize'>>): void;
}
const KEY = 'contact.settings';
function clampSize(n: unknown): number {
  const v = typeof n === 'number' && Number.isFinite(n) ? n : CARD_SIZE.default;
  return Math.min(CARD_SIZE.max, Math.max(CARD_SIZE.min, Math.round(v)));
}
const saved = (() => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
  } catch {
    return {};
  }
})();
export const useSettings = create<Settings>((set, get) => ({
  holo: saved.holo ?? true,
  background: saved.background ?? true,
  cardSize: clampSize(saved.cardSize),
  set(p) {
    set(p.cardSize === undefined ? p : { ...p, cardSize: clampSize(p.cardSize) });
    const { holo, background, cardSize } = get();
    localStorage.setItem(KEY, JSON.stringify({ holo, background, cardSize }));
  },
}));
