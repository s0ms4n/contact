import { useEffect, useState } from 'react';
import { TYPE_LABEL, isLandscape, type Card } from '../lib/cards';

const TYPE_HUE: Record<string, [string, string]> = {
  character: ['#5b3fd0', '#2a1a63'],
  event: ['#c2417d', '#5e1a3a'],
  item: ['#2a8f8f', '#124646'],
  scene: ['#3a7bd5', '#17305e'],
  story: ['#c28a2c', '#5a3d10'],
  main_character: ['#8b5cf6', '#2d1a6b'],
  token: ['#6b7280', '#262a33'],
};

/** Shown while a card's art is not cached yet: the card's own facts on a colour keyed to its type. */
export function Placeholder({ card }: { card: Card }) {
  const [a, b] = TYPE_HUE[card.type] ?? TYPE_HUE.token!;
  return (
    <div
      className="card-ph relative flex h-full w-full flex-col justify-between overflow-hidden p-[7%] text-white/90"
      style={{ ['--ph-a' as string]: a, ['--ph-b' as string]: b }}
    >
      <div className="flex items-start justify-between">
        {card.cost !== undefined ? (
          <span className="grid h-[2.2em] w-[2.2em] place-items-center rounded-full bg-black/35 text-[1.1em] font-bold">
            {card.cost}
          </span>
        ) : (
          <span />
        )}
        <span className="rounded bg-black/30 px-1.5 py-0.5 text-[0.62em] uppercase tracking-wide">
          {TYPE_LABEL[card.type]}
        </span>
      </div>
      <div className="text-center text-[0.95em] font-semibold leading-tight drop-shadow">{card.name}</div>
      <div className="flex items-end justify-between text-[0.62em] text-white/70">
        <span>{card.number}</span>
        {card.inspiration !== undefined && (
          <span className="rounded-full bg-black/35 px-2 py-0.5 text-[1.6em] font-bold text-white">
            {card.inspiration}
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * A card image served from this server's art cache. Until the server has fetched it (it queues the card the
 * first time it is asked for), a placeholder is shown, and we ask again with a growing delay.
 */
export function CardArt({
  card,
  size = 'thumb',
  className = '',
}: {
  card: Card;
  size?: 'thumb' | 'full';
  className?: string;
}) {
  const [state, setState] = useState<'loading' | 'ok' | 'missing'>('loading');
  const [attempt, setAttempt] = useState(0);
  const src = `/api/art/${encodeURIComponent(card.number)}?size=${size}${attempt ? `&r=${attempt}` : ''}`;

  useEffect(() => {
    setState('loading');
    setAttempt(0);
  }, [card.number, size]);

  useEffect(() => {
    if (state !== 'missing' || attempt >= 8) return;
    const t = setTimeout(() => setAttempt((n) => n + 1), Math.min(30_000, 3000 * 2 ** attempt));
    return () => clearTimeout(t);
  }, [state, attempt]);

  return (
    <div
      className={`relative w-full overflow-hidden bg-raised ${isLandscape(card) ? 'aspect-[88/63] rounded-[3.6%/5%]' : 'aspect-[63/88] rounded-[5%/3.6%]'} ${className}`}
      style={{ fontSize: 'clamp(9px, 1.1vw, 14px)' }}
    >
      {state !== 'ok' && <Placeholder card={card} />}
      {state !== 'missing' && (
        <img
          key={src}
          src={src}
          alt={card.name}
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={() => setState('ok')}
          onError={() => setState('missing')}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${state === 'ok' ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
    </div>
  );
}
