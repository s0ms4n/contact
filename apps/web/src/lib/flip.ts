import { useLayoutEffect, useRef, type RefObject } from 'react';
import { useSocket } from './socket';

/**
 * Cards glide to where they land instead of jumping. After every render a card remembers where it is on screen; when it
 * next shows up somewhere else (a different zone, so a fresh element) it slides from the old spot. A card that was a
 * hidden back until now (drawn from the deck, a Plan that was revealed) slides from the pile it came from, which the
 * latest game events name.
 */
const lastSeen = new Map<string, DOMRect>();

const reduced = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** A pile or area on the table that cards come from, marked with `data-anchor`. */
export const anchorRect = (name: string): DOMRect | null =>
  document.querySelector(`[data-anchor="${name}"]`)?.getBoundingClientRect() ?? null;

/** Where a card with no earlier position came from, judging by the newest events that mention it. */
function originOf(id: string): DOMRect | null {
  const batch = useSocket.getState().game?.history.at(-1);
  if (!batch) return null;
  for (const e of batch.events) {
    const ids = e.cards ?? (e.card ? [e.card] : []);
    if (!ids.includes(id)) continue;
    if (e.t === 'move' && e.from && e.from !== e.to) return anchorRect(`${e.p}-${e.from}`);
    if (e.t === 'play') return anchorRect(`${e.p}-hand`);
    if (e.t === 'intervene') return anchorRect(`${(e.data?.owner as number | undefined) ?? 0}-plan-${e.n}`);
  }
  return null;
}

export const DURATION = 380;

/** Slide an element from `from` to where it is now. */
export function glide(el: HTMLElement, from: DOMRect, flip = false) {
  const to = el.getBoundingClientRect();
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  if (Math.abs(dx) < 4 && Math.abs(dy) < 4 && !flip) return;
  const s = to.width ? Math.min(1.6, Math.max(0.4, from.width / to.width)) : 1;
  el.animate(
    [
      {
        transform: `translate(${dx}px, ${dy}px) scale(${s})${flip ? ' perspective(700px) rotateY(180deg)' : ''}`,
        zIndex: 60,
      },
      { transform: 'translate(0, 0) scale(1)', zIndex: 60 },
    ],
    { duration: DURATION, easing: 'cubic-bezier(0.22, 0.8, 0.3, 1)' },
  );
}

/** Makes one card glide whenever it appears or turns up in a new place. */
export function useGlide(ref: RefObject<HTMLElement | null>, id: string, enabled: boolean) {
  const mounted = useRef(false);
  const node = useRef<HTMLElement | null>(null);
  // just before the element goes away, note where it was, so the card can glide on from there in its new place
  useLayoutEffect(
    () => () => {
      if (node.current?.isConnected) lastSeen.set(id, node.current.getBoundingClientRect());
    },
    [id],
  );
  useLayoutEffect(() => {
    const el = ref.current;
    node.current = el;
    if (!el || !enabled) return;
    const now = el.getBoundingClientRect();
    const before = lastSeen.get(id);
    const first = !mounted.current;
    mounted.current = true;
    if (!reduced() && first && now.width > 0) {
      const from = before ?? originOf(id);
      if (from && (Math.abs(from.left - now.left) > 4 || Math.abs(from.top - now.top) > 4)) glide(el, from);
    }
    lastSeen.set(id, now);
  });
}

/** Turns a card over when `faceDown` changes (a Scene or Plan flipping), like a card on a table. */
export function useTurnOver(ref: RefObject<HTMLElement | null>, faceDown: boolean) {
  const prev = useRef(faceDown);
  useLayoutEffect(() => {
    if (prev.current === faceDown) return;
    prev.current = faceDown;
    if (reduced()) return;
    ref.current?.animate(
      [{ transform: 'perspective(700px) rotateY(90deg)' }, { transform: 'perspective(700px) rotateY(0deg)' }],
      { duration: 320, easing: 'ease-out' },
    );
  }, [ref, faceDown]);
}
