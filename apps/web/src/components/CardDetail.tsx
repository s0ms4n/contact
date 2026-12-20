import { useEffect, type ReactNode } from 'react';
import { SET_LABEL, TYPE_LABEL, FOIL_NAME, foilTier, isLandscape, isShining, type Card } from '../lib/cards';
import type { Owned } from '../lib/collection';
import { CardArt } from './CardArt';
import { OwnedControl } from './OwnedControl';
import { HoloCard } from './HoloCard';

const Stat = ({ label, value }: { label: string; value: string | number }) => (
  <div className="rounded-lg bg-raised px-3 py-2">
    <div className="text-[11px] uppercase tracking-wide text-mute">{label}</div>
    <div className="text-lg font-semibold">{value}</div>
  </div>
);

/** Large view of one card with its facts. ← and → step through the current list; Esc closes. */
export function CardDetail({
  card,
  onClose,
  onStep,
  owned,
  onSet,
  extra,
}: {
  card: Card;
  onClose(): void;
  onStep(delta: number): void;
  owned?: Owned;
  onSet?: (next: Owned) => void;
  extra?: ReactNode;
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') onStep(1);
      else if (e.key === 'ArrowLeft') onStep(-1);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose, onStep]);

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal
      aria-label={card.name}
    >
      <div
        className="relative flex max-h-full w-full max-w-4xl flex-col gap-6 overflow-auto rounded-2xl border border-line bg-surface/95 p-6 shadow-2xl md:flex-row"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`mx-auto shrink-0 ${isLandscape(card) ? 'w-80 md:w-[28rem]' : 'w-64 md:w-80'}`}>
          <HoloCard tier={foilTier(card)} tilt={16} landscape={isLandscape(card)}>
            <CardArt card={card} size="full" />
          </HoloCard>
        </div>
        <div className="min-w-0 flex-1 space-y-4">
          <div>
            <div className="text-xs uppercase tracking-wide text-mute">
              {card.number} · {SET_LABEL[card.set] ?? card.set}
              {isShining(card) && (
                <span className="ml-2 rounded bg-pink/20 px-1.5 py-0.5 text-pink">Shining</span>
              )}
              {card.variant && (
                <span className="ml-2 rounded bg-accent2/15 px-1.5 py-0.5 text-accent2">
                  {card.variant} variant
                </span>
              )}
            </div>
            <h2 className="text-2xl font-bold">{card.name}</h2>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Type" value={TYPE_LABEL[card.type]} />
            {card.cost !== undefined && <Stat label="Harmony" value={card.cost} />}
            {card.inspiration !== undefined && <Stat label="Inspiration" value={card.inspiration} />}
            {card.rarity && <Stat label="Rarity" value={card.rarity} />}
            {foilTier(card) > 0 && <Stat label="Foil" value={FOIL_NAME[foilTier(card)]} />}
            {card.stage && <Stat label="Stage" value={['', 'I', 'II', 'III', 'IV'][card.stage]!} />}
          </div>
          {onSet && (
            <div className="rounded-lg border border-line p-3">
              <div className="mb-2 text-[11px] uppercase tracking-wide text-mute">In your collection</div>
              <OwnedControl owned={owned} onChange={onSet} />
            </div>
          )}
          {extra}
          {card.keywords.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {card.keywords.map((k) => (
                <span key={k} className="rounded-full border border-line px-2.5 py-0.5 text-xs text-mute">
                  {k}
                </span>
              ))}
            </div>
          )}
          {card.text ? (
            <div className="space-y-2 whitespace-pre-line rounded-lg bg-raised p-4 text-sm leading-relaxed">
              {card.text}
            </div>
          ) : (
            <p className="text-sm text-mute">
              No card text recorded
              {card.type === 'character' ? ' (this character may simply have no ability)' : ''}.
            </p>
          )}
          {card.status && card.status !== 'released' && (
            <p className="text-sm text-pink">
              {card.status === 'upcoming' ? 'Not released yet.' : 'Chinese-exclusive printing.'}
            </p>
          )}
          {card.errata && <p className="text-sm text-accent2">Errata: {card.errata}</p>}
        </div>
        <button
          onClick={onClose}
          className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full bg-raised text-mute hover:text-ink"
          aria-label="Close"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
