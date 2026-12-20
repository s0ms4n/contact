import { useRef, type ReactNode } from 'react';
import type { FoilTier } from '../lib/cards';
import { useSettings } from '../lib/store';

/**
 * Wraps a card in a pointer-tracked tilt and, depending on `tier`, a foil: see the .holo rules in index.css.
 * Tier 0 (plain spells and items) only tilts a little and has no shine at all. The CSS variables are written straight
 * to the element, so moving the mouse never re-renders React.
 */
export function HoloCard({
  children,
  tier = 0,
  tilt = 12,
  landscape = false,
  className = '',
}: {
  children: ReactNode;
  tier?: FoilTier;
  tilt?: number;
  /** Story cards are landscape: the rounded corners and the foil mask turn with them. */
  landscape?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const raf = useRef(0);
  const enabled =
    useSettings((s) => s.holo) && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const move = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el) return;
    const { clientX, clientY } = e;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      const r = el.getBoundingClientRect();
      const x = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
      const y = Math.min(1, Math.max(0, (clientY - r.top) / r.height));
      const k = tier === 0 ? 0.5 : 1; // plain cards tilt less: they are not shiny
      el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
      el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
      el.style.setProperty('--rx', `${((0.5 - y) * tilt * k).toFixed(2)}deg`);
      el.style.setProperty('--ry', `${((x - 0.5) * tilt * k).toFixed(2)}deg`);
      el.style.setProperty('--hover', '1');
      el.dataset.active = 'true';
    });
  };
  const leave = () => {
    const el = ref.current;
    if (!el) return;
    cancelAnimationFrame(raf.current);
    for (const v of ['--rx', '--ry']) el.style.setProperty(v, '0deg');
    el.style.setProperty('--hover', '0');
    el.dataset.active = 'false';
  };

  // The foil is effects only: it never changes layout, and a reader without hover still sees the card.
  if (!enabled) return <div className={className}>{children}</div>;
  return (
    <div
      ref={ref}
      className={`holo ${className}`}
      data-tier={tier}
      data-landscape={landscape || undefined}
      onPointerMove={move}
      onPointerLeave={leave}
    >
      {children}
      {tier > 0 && (
        <div className="holo-fx" aria-hidden>
          <i className="holo-sheen" />
          {tier >= 2 && <i className="holo-rainbow" />}
          {tier >= 3 && <i className="holo-glitter" />}
          {tier >= 4 && <i className="holo-cosmic" />}
          {tier >= 4 && <i className="holo-rainbow-2" />}
          <i className="holo-glare" />
        </div>
      )}
    </div>
  );
}
