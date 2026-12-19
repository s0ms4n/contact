import type { DeckIssue, DeckList } from '@contact/engine';
import { api } from './api';

export interface DeckSummary {
  id: string;
  name: string;
  updatedAt: string;
  valid: boolean;
  issues: DeckIssue[];
  list: DeckList;
}

export const listDecks = () => api<{ decks: DeckSummary[] }>('/api/decks').then((r) => r.decks);
export const createDeck = (name: string, list: DeckList) =>
  api<DeckSummary>('/api/decks', { body: { name, list } });
export const saveDeck = (id: string, name: string, list: DeckList) =>
  api<DeckSummary>(`/api/decks/${id}`, { method: 'PUT', body: { name, list } });
export const deleteDeck = (id: string) => api(`/api/decks/${id}`, { method: 'DELETE' });

/** Same write as `saveDeck`, but allowed to finish while the page is closing. */
export const saveDeckOnExit = (id: string, name: string, list: DeckList) =>
  void fetch(`/api/decks/${id}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, list }),
    credentials: 'same-origin',
    keepalive: true,
  }).catch(() => {});

export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}
