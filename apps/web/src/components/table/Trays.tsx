import type { GameView } from '@contact/engine';
import { act } from '../../lib/tableUi';
import { defOf, sides, type Defs } from '../../lib/tableModel';
import { GameCard } from './GameCard';

/**
 * Cards that are out of the deck for a moment: your private look at the top of the deck (only you see it), and cards
 * either player has revealed (both see them). They sit in a tray over the table until each card is placed somewhere.
 */
export function Trays({ view, defs }: { view: GameView; defs: Defs }) {
  const { me, opp } = sides(view);
  // Scenes can only go back to the Scene Deck or into the Scene Area, never to the hand or the main deck
  const isScene = (id: string) => defOf(defs, view, id)?.type === 'scene';
  const toHand = (id: string) =>
    void act({ type: 'move', card: id, to: isScene(id) ? { zone: 'scenes' } : { zone: 'hand' } });
  const toDeck = (id: string, pos: 'top' | 'bottom') =>
    void act({ type: 'move', card: id, to: { zone: isScene(id) ? 'sceneDeck' : 'deck', pos } });
  const trays = [
    { key: 'looking', title: 'Your private look at the top of the deck', cards: me.looking, mine: true },
    { key: 'revealed-me', title: 'You revealed', cards: me.revealed, mine: true },
    { key: 'revealed-opp', title: 'Your opponent revealed', cards: opp.revealed, mine: false },
  ].filter((t) => t.cards.length);
  if (!trays.length) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[calc(var(--cw)*1.2)] z-20 flex flex-col items-center gap-2 px-4">
      {trays.map((t) => (
        <div
          key={t.key}
          className="pop-in pointer-events-auto rounded-2xl border border-accent/40 bg-surface/95 p-2.5 shadow-2xl backdrop-blur"
          data-testid={`tray-${t.key}`}
        >
          <div className="mb-1.5 flex items-center gap-3 text-xs">
            <span className="font-semibold text-accent2">{t.title}</span>
            {t.mine && (
              <>
                <button
                  className="rounded-md bg-raised px-2 py-0.5 hover:bg-line"
                  onClick={() => t.cards.forEach(toHand)}
                >
                  All to hand
                </button>
                <button
                  className="rounded-md bg-raised px-2 py-0.5 hover:bg-line"
                  onClick={() => t.cards.forEach((id) => toDeck(id, 'bottom'))}
                >
                  All to the bottom
                </button>
                <button
                  className="rounded-md bg-raised px-2 py-0.5 hover:bg-line"
                  onClick={() => [...t.cards].reverse().forEach((id) => toDeck(id, 'top'))}
                >
                  All back on top
                </button>
              </>
            )}
          </div>
          <div className="flex gap-2">
            {t.cards.map((id) => (
              <GameCard key={id} view={view} defs={defs} id={id} scale={0.8} noTap />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
