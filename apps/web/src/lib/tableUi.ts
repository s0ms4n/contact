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
  | { kind: 'boost'; scene: string }; // choose the character an Ins Boost helps

interface TableUi {
  selected: string | null;
  hovered: string | null;
  mode: Mode;
  notice: { text: string; at: number } | null;
  select(id: string | null): void;
  hover(id: string | null): void;
  setMode(m: Mode): void;
  say(text: string): void;
}

export const useTableUi = create<TableUi>((set) => ({
  selected: null,
  hovered: null,
  mode: { kind: 'none' },
  notice: null,
  select: (id) => set({ selected: id }),
  hover: (id) => set({ hovered: id }),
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
