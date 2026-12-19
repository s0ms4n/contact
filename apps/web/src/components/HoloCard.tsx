import { useRef, type ReactNode } from 'react';
import { useSettings } from '../lib/store';

/**
 * Wraps a card in a tilt/glare/foil effect that follows the pointer. The effect is driven by CSS variables written
 * straight to the element (no React re-render per mouse move). `foil` is 0..1 and scales the rainbow layer.
 */
export function HoloCard({
  children,
  foil = 0.5,
  tilt = 12,
  className = '',
}: {
  children: ReactNode;
  foil?: number;
  tilt?: number;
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
      const x = (clientX - r.left) / r.width;
      const y = (clientY - r.top) / r.height;
      el.style.setProperty('--mx', `${x * 100}%`);
      el.style.setProperty('--my', `${y * 100}%`);
      el.style.setProperty('--rx', `${(0.5 - y) * tilt}deg`);
      el.style.setProperty('--ry', `${(x - 0.5) * tilt}deg`);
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

  if (!enabled) return <div className={className}>{children}</div>;
  return (
    <div
      ref={ref}
      className={`holo ${className}`}
      style={{ ['--foil' as string]: foil }}
      onPointerMove={move}
      onPointerLeave={leave}
    >
      {children}
      <div className="holo-fx" />
    </div>
  );
}
