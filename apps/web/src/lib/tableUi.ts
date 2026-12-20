import type { Action, Warning } from '@contact/engine';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { loadCards, type Card } from './cards';
import { useSocket } from './socket';

/** What the next click on a card will do, when the player has started a two-step action. */
export type Mode =
  | { kind: 'none' }
  | { kind: 'arrow'; from: string }
  | { kind: 'target'; entry: string }
  | { kind: 'adorn'; card: string } // choose the character an Item goes on
  | { kind: 'boost'; scene: string; amount: number } // choose the character an Ins Boost helps
  | { kind: 'attach'; card: string } // move an Item to another character
  | { kind: 'token'; number: string; name: string }; // choose the character a new token goes on

/** Windows over the table. */
export type Dialog =
  | { kind: 'mod'; card: string }
  | { kind: 'token'; card?: string } // with a card: add to it now; without: pick a token, then a character
  | { kind: 'browse'; seat: 0 | 1 }
  | { kind: 'discard'; excess: number } // over the hand limit at the end of the turn: choose what to discard
  | { kind: 'help' };

interface TableUi {
  selected: string | null;
  /** Where the selected card was clicked, so its menu opens beside it even if the card is drawn twice. */
  anchor: DOMRect | null;
  dialog: Dialog | null;
  hovered: string | null;
  /** True while the C key is held: hovering a card then adds and removes counters. */
  counting: boolean;
  mode: Mode;
  notice: { text: string; at: number } | null;
  select(id: string | null, anchor?: DOMRect | null): void;
  openDialog(d: Dialog | null): void;
  hover(id: string | null): void;
  setCounting(on: boolean): void;
  setMode(m: Mode): void;
  say(text: string): void;
}

export const useTableUi = create<TableUi>((set) => ({
  selected: null,
  anchor: null,
  dialog: null,
  hovered: null,
  counting: false,
  mode: { kind: 'none' },
  notice: null,
  select: (id, anchor = null) => set({ selected: id, anchor: id ? anchor : null }),
  openDialog: (dialog) => set({ dialog, selected: null }),
  hover: (id) => set({ hovered: id }),
  setCounting: (counting) => set({ counting }),
  setMode: (mode) => set({ mode, selected: null }),
  say: (text) => set({ notice: { text, at: Date.now() } }),
}));

/**
 * Sends a game action. Rule warnings ("it is not your turn") do not block anything: they are shown as a short
 * notice. Hard errors come back from the server and are shown by the app's error toast.
 */
export async function act(action: Action): Promise<boolean> {
  try {
    const warnings: Warning[] = await useSocket.getState().act(action);
    if (warnings[0]) useTableUi.getState().say(warnings[0].message);
    return true;
  } catch {
    return false;
  }
}

let defsPromise: Promise<Map<string, Card>> | null = null;
/** All card definitions by number, loaded once. `null` while loading. */
export function useDefs(): Map<string, Card> | null {
  const [defs, setDefs] = useState<Map<string, Card> | null>(null);
  useEffect(() => {
    defsPromise ??= loadCards().then((cs) => new Map(cs.map((c) => [c.number, c])));
    let live = true;
    void defsPromise.then((d) => live && setDefs(d));
    return () => void (live = false);
  }, []);
  return defs;
}
