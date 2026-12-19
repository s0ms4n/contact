import { useEffect, useLayoutEffect, useState } from 'react';
import type { GameEvent } from '@contact/engine';
import { useSocket } from '../../lib/socket';
import type { Fx } from '../../lib/game';

interface Spot {
  x: number;
  y: number;
}
const centre = (id: string | undefined): Spot | null => {
  if (!id) return null;
  const r = document.querySelector(`[data-cid="${CSS.escape(id)}"]`)?.getBoundingClientRect();
  return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
};

/** One ping or arrow. Its position is measured when it arrives; it removes itself after its animation. */
function FxItem({ fx, ev, mine }: { fx: Fx; ev: GameEvent; mine: boolean }) {
  const remove = useSocket((s) => s.removeFx);
  const [spots, setSpots] = useState<{ a: Spot | null; b: Spot | null } | null>(null);
  useLayoutEffect(() => {
    setSpots({ a: centre(ev.card), b: ev.t === 'arrow' ? centre(ev.data?.to as string) : null });
  }, [ev]);
  useEffect(() => {
    const t = setTimeout(() => remove(fx.id), ev.t === 'arrow' ? 4500 : 2600);
    return () => clearTimeout(t);
  }, [fx.id, ev.t, remove]);

  const colour = mine ? '#5eead4' : '#f472b6';
  if (!spots?.a) {
    // a ping with no card (just words), or a card that is not on screen: show the words only
    return ev.text ? (
      <div
        className="pop-in fixed left-1/2 top-24 z-[45] -translate-x-1/2 rounded-full bg-surface/95 px-4 py-1.5 text-sm shadow-xl ring-1"
        style={{ ['--tw-ring-color' as string]: colour }}
      >
        {ev.text}
      </div>
    ) : null;
  }
  if (ev.t === 'ping') {
    return (
      <div className="pointer-events-none fixed z-[45]" style={{ left: spots.a.x, top: spots.a.y }}>
        <span
          data-testid="fx-ping"
          className="absolute -left-10 -top-10 h-20 w-20 rounded-full border-4"
          style={{ borderColor: colour, animation: 'fx-ping 1.1s ease-out 2' }}
        />
        {ev.text && (
          <span
            className="pop-in absolute left-6 top-6 whitespace-nowrap rounded-full bg-surface/95 px-3 py-1 text-sm shadow-xl ring-1"
            style={{ ['--tw-ring-color' as string]: colour }}
          >
            {ev.text}
          </span>
        )}
      </div>
    );
  }
  if (!spots.b) return null;
  const { a, b } = spots;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - Math.hypot(b.x - a.x, b.y - a.y) * 0.15 };
  return (
    <svg className="pointer-events-none fixed inset-0 z-[45] h-full w-full" data-testid="fx-arrow">
      <defs>
        <marker id={`ah-${fx.id}`} markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
          <path d="M0,0 L8,4 L0,8 z" fill={colour} />
        </marker>
      </defs>
      <path
        d={`M${a.x},${a.y} Q${mid.x},${mid.y} ${b.x},${b.y}`}
        fill="none"
        stroke={colour}
        strokeWidth="4"
        strokeLinecap="round"
        pathLength={1}
        strokeDasharray="1"
        markerEnd={`url(#ah-${fx.id})`}
        style={{ animation: 'fx-arrow 0.5s ease-out both', filter: `drop-shadow(0 0 6px ${colour})` }}
      />
      {ev.text && (
        <text
          x={mid.x}
          y={mid.y - 8}
          textAnchor="middle"
          fill="white"
          fontSize="14"
          fontWeight="600"
          style={{ paintOrder: 'stroke', stroke: '#0b0d17', strokeWidth: 4 }}
        >
          {ev.text}
        </text>
      )}
    </svg>
  );
}

/** Pings and arrows from either player, drawn over the table. They are never part of the game state. */
export function FxLayer({ viewer }: { viewer: 0 | 1 }) {
  const fx = useSocket((s) => s.game?.fx ?? []);
  return (
    <>
      {fx.flatMap((f) =>
        f.events.map((ev, i) => <FxItem key={`${f.id}-${i}`} fx={f} ev={ev} mine={f.by === viewer} />),
      )}
    </>
  );
}
