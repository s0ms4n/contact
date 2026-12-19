import { useState, type DragEvent, type ReactNode } from 'react';
import type { GameView, PlayerView } from '@contact/engine';
import { act, useTableUi } from '../../lib/tableUi';
import { defOf, inspirationOf, isHidden, sides, type Defs, type Seat } from '../../lib/tableModel';
import { CARD_MIME, CardBack, GameCard } from './GameCard';
import { FloatMenu, type MenuItem } from './FloatMenu';
import { Trays } from './Trays';
import { useLookUrl } from '../../lib/appearance';
import { useSocket } from '../../lib/socket';

interface P {
  view: GameView;
  defs: Defs;
}

/** An area that accepts a card dragged from the player's own side of the table. */
function DropZone({
  onCard,
  children,
  className = '',
  label,
}: {
  onCard(id: string): void;
  children: ReactNode;
  className?: string;
  label: string;
}) {
  const [over, setOver] = useState(false);
  const ok = (e: DragEvent) => e.dataTransfer.types.includes(CARD_MIME);
  return (
    <div
      aria-label={label}
      onDragOver={(e) => ok(e) && (e.preventDefault(), setOver(true))}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const id = e.dataTransfer.getData(CARD_MIME);
        if (id) (e.preventDefault(), onCard(id));
      }}
      className={`rounded-xl transition-colors ${over ? 'bg-accent2/15 outline outline-2 outline-accent2/60' : ''} ${className}`}
    >
      {children}
    </div>
  );
}

const slotBox =
  'relative grid place-items-center rounded-[6%/4.5%] border border-dashed border-line/70 bg-bg/30';

/** A pile (deck, Scene Deck, Retirement): the card count, and a menu of what you can do with it. */
function Pile({
  view,
  defs,
  label,
  count,
  top,
  menu,
  mine,
  drop,
  seat,
  scene = false,
}: P & {
  seat: Seat;
  scene?: boolean;
  label: string;
  count: number;
  top?: string;
  menu?: MenuItem[];
  mine: boolean;
  drop?: (id: string) => void;
}) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const body = (
    <button
      className={`relative block ${count ? '' : 'opacity-40'}`}
      style={{ width: 'calc(var(--cw) * 0.62)' }}
      aria-label={`${label}: ${count} card${count === 1 ? '' : 's'}`}
      onClick={(e) => menu?.length && setAnchor(e.currentTarget.getBoundingClientRect())}
    >
      {count > 1 && (
        <span className="absolute inset-0 translate-x-[3px] translate-y-[3px] rounded-[5%/3.6%] border border-white/10 bg-raised" />
      )}
      {top && !isHidden(top) && view.cards[top] ? (
        <div className="pointer-events-none">
          <GameCard view={view} defs={defs} id={top} scale={0.62} noTap />
        </div>
      ) : (
        <CardBack seat={seat} scene={scene} />
      )}
      <span
        className="absolute -bottom-1 -right-1 grid min-w-[1.6em] place-items-center rounded-full bg-bg px-1 text-xs font-bold ring-1 ring-line"
        data-testid={`count-${label}`}
      >
        {count}
      </span>
    </button>
  );
  return (
    <div className="flex flex-col items-center gap-1">
      {drop ? (
        <DropZone label={`Drop on ${label}`} onCard={drop}>
          {body}
        </DropZone>
      ) : (
        body
      )}
      <span className="text-[10px] uppercase tracking-wide text-mute">{label}</span>
      {anchor && menu && (
        <FloatMenu anchor={anchor} items={menu} title={label} onClose={() => setAnchor(null)} />
      )}
    </div>
  );
}

function Support({ view, defs, p, seat }: P & { p: PlayerView; seat: Seat }) {
  const mine = seat === view.viewer;
  const pileMenu = (zone: 'deck' | 'sceneDeck'): MenuItem[] =>
    !mine
      ? []
      : [
          ...(zone === 'deck'
            ? [
                { label: 'Draw a card', run: () => void act({ type: 'draw' }) },
                { label: 'Draw 2', run: () => void act({ type: 'draw', n: 2 }) },
                { label: 'Look at the top 3 (private)', run: () => void act({ type: 'look_top', n: 3 }) },
              ]
            : []),
          { label: 'Reveal the top card', run: () => void act({ type: 'reveal_top', n: 1, zone }) },
          { label: 'Shuffle', run: () => void act({ type: 'shuffle', zone }) },
        ];
  const retire = p.retirement.at(-1);
  return (
    <div className={`flex items-end justify-center gap-5 ${mine ? '' : 'flex-row-reverse'}`}>
      <div className="flex items-end gap-2" aria-label="Main Character and Story">
        {[p.mainCharacter, ...p.stories].map((id, i) => (
          <div key={id} className={`relative ${i > 0 && i - 1 < p.stage ? 'opacity-45' : ''}`}>
            <GameCard view={view} defs={defs} id={id} scale={0.62} noTap />
            <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 rounded bg-bg/90 px-1 text-[10px] font-bold text-mute ring-1 ring-line">
              {i === 0 ? 'MC' : ['I', 'II', 'III', 'IV'][i - 1]}
            </span>
          </div>
        ))}
      </div>
      <div className="flex items-end gap-1.5" aria-label="Plans">
        {p.plans.map((id, i) => (
          <DropZone
            key={i}
            label={`Plan ${i + 1}`}
            onCard={(c) => mine && void act({ type: 'move', card: c, to: { zone: 'plan', stage: i + 1 } })}
          >
            <div className="relative" style={{ width: 'calc(var(--cw) * 0.62)' }}>
              {id ? (
                <CardBack seat={seat} />
              ) : (
                <div className="aspect-[63/88] rounded-[5%/3.6%] border border-dashed border-line/60" />
              )}
              <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 rounded bg-bg/90 px-1 text-[10px] font-bold text-mute ring-1 ring-line">
                {['I', 'II', 'III', 'IV'][i]}
              </span>
            </div>
          </DropZone>
        ))}
      </div>
      <div className="flex items-end gap-2" aria-label="Scenes">
        <div
          className="flex items-end"
          style={{ minWidth: 'calc(var(--cw) * 0.62)' }}
          data-testid={mine ? 'my-scenes' : 'opp-scenes'}
        >
          {p.scenes.map((id, i) => (
            <div
              key={id}
              style={{ marginLeft: i ? `calc(var(--cw) * ${p.scenes.length > 4 ? -0.28 : -0.12})` : 0 }}
            >
              <GameCard view={view} defs={defs} id={id} scale={0.62} />
            </div>
          ))}
          {!p.scenes.length && (
            <div
              className="aspect-[63/88] rounded-[5%/3.6%] border border-dashed border-line/60"
              style={{ width: 'calc(var(--cw) * 0.62)' }}
            />
          )}
        </div>
      </div>
      <div className="flex items-end gap-2">
        <Pile
          view={view}
          defs={defs}
          seat={seat}
          label="Deck"
          count={p.deck.length}
          mine={mine}
          menu={pileMenu('deck')}
        />
        <Pile
          view={view}
          defs={defs}
          seat={seat}
          scene
          label="Scene Deck"
          count={p.sceneDeck.length}
          mine={mine}
          menu={pileMenu('sceneDeck')}
        />
        <Pile
          view={view}
          defs={defs}
          seat={seat}
          label="Retired"
          count={p.retirement.length}
          top={retire}
          mine={mine}
          menu={[
            {
              label: 'Browse Retirement',
              run: () => useTableUi.getState().openDialog({ kind: 'browse', seat }),
            },
          ]}
          drop={mine ? (id) => void act({ type: 'move', card: id, to: { zone: 'retirement' } }) : undefined}
        />
      </div>
    </div>
  );
}

function Adventure({ view, defs, p, seat }: P & { p: PlayerView; seat: Seat }) {
  const mine = seat === view.viewer;
  return (
    <div
      className="flex items-center justify-center"
      style={{ gap: 'calc(var(--cw) * 0.55)' }}
      aria-label={mine ? 'Your Adventure Area' : "Opponent's Adventure Area"}
    >
      {p.adventure.map((id, slot) => (
        <DropZone
          key={slot}
          label={`${mine ? 'Your' : 'Opponent'} slot ${slot + 1}`}
          onCard={(c) => {
            if (!mine) return;
            const from = view.players[view.viewer].adventure.includes(c) ? 'adventure' : 'other';
            const d = defOf(defs, view, c);
            if (from === 'adventure') void act({ type: 'move', card: c, to: { zone: 'adventure', slot } });
            else if (d?.type === 'character') void act({ type: 'play', card: c, slot });
            else if (d?.type === 'item')
              void act({ type: 'play', card: c, target: p.adventure[slot] ?? undefined });
            else void act({ type: 'play', card: c });
          }}
        >
          <div
            className={slotBox}
            style={{ width: 'var(--cw)', aspectRatio: '63 / 88' }}
            data-testid={`${mine ? 'my' : 'opp'}-slot-${slot}`}
          >
            {id ? (
              <GameCard view={view} defs={defs} id={id} showAttached className="absolute inset-0" />
            ) : (
              <span className="text-xs text-mute/60">{slot + 1}</span>
            )}
          </div>
        </DropZone>
      ))}
    </div>
  );
}

/** Your hand fans along the bottom and lifts when hovered; the opponent's is a row of backs. */
function Hand({ view, defs, p, seat }: P & { p: PlayerView; seat: Seat }) {
  const mine = seat === view.viewer;
  const n = p.hand.length;
  return (
    <DropZone
      label={mine ? 'Your hand' : "Opponent's hand"}
      onCard={(id) => mine && void act({ type: 'move', card: id, to: { zone: 'hand' } })}
      className={`flex items-end justify-center ${mine ? 'min-h-[calc(var(--cw)*1.1)] pb-1' : 'h-[calc(var(--cw)*0.42)] items-start overflow-hidden'}`}
    >
      <div className="flex items-end" data-testid={mine ? 'my-hand' : 'opp-hand'}>
        {p.hand.map((id, i) => (
          <div
            key={mine ? id : i}
            className={
              mine
                ? 'transition-transform duration-150 hover:z-30 hover:-translate-y-[38%] hover:scale-110'
                : ''
            }
            style={{
              marginLeft: i ? `calc(var(--cw) * ${n > 7 ? -0.34 : n > 5 ? -0.22 : -0.1})` : 0,
              transform: mine ? `rotate(${(i - (n - 1) / 2) * 1.6}deg)` : undefined,
            }}
          >
            {mine ? (
              <GameCard view={view} defs={defs} id={id} />
            ) : (
              <div style={{ width: 'calc(var(--cw) * 0.62)' }}>
                <CardBack seat={seat} />
              </div>
            )}
          </div>
        ))}
        {!n && (
          <span className="px-4 py-6 text-sm text-mute">
            {mine ? 'Your hand is empty' : 'No cards in hand'}
          </span>
        )}
      </div>
    </DropZone>
  );
}

function LaneBtn({ children, onClick, quiet }: { children: ReactNode; onClick(): void; quiet?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full px-2 py-0.5 font-semibold ${quiet ? 'bg-raised text-ink hover:bg-line' : 'bg-accent text-bg'}`}
    >
      {children}
    </button>
  );
}

/** Between the two Adventure rows: each lane's totals and, in the Contact Phase, a button to resolve it. */
function Lanes({ view, defs }: P) {
  const { me, opp } = sides(view);
  const active = view.turn.active === view.viewer;
  const contact = view.status === 'playing' && view.turn.phase === 'contact';
  return (
    <div className="flex items-center justify-center" style={{ gap: 'calc(var(--cw) * 0.55)' }}>
      {[0, 1, 2].map((lane) => {
        const a = me.adventure[lane];
        const b = opp.adventure[lane];
        const ta = a ? inspirationOf(defOf(defs, view, a), view.cards[a]) : undefined;
        const tb = b ? inspirationOf(defOf(defs, view, b), view.cards[b]) : undefined;
        const done = view.lanesDone[lane];
        return (
          <div
            key={lane}
            className="flex items-center justify-center gap-2 text-xs"
            style={{ width: 'var(--cw)' }}
          >
            <span className="font-bold tabular-nums" data-testid={`lane-${lane}`}>
              {ta ?? '–'} <span className="text-mute">vs</span> {tb ?? '–'}
            </span>
            {contact && active && !done && (
              <div className="flex gap-1">
                {a && b ? (
                  <LaneBtn onClick={() => void act({ type: 'resolve_lane', lane })}>Resolve</LaneBtn>
                ) : a ? (
                  <>
                    <LaneBtn onClick={() => void act({ type: 'promote', lane })}>Promote</LaneBtn>
                    <LaneBtn quiet onClick={() => void act({ type: 'intervene', lane })}>
                      Intervene
                    </LaneBtn>
                  </>
                ) : (
                  <LaneBtn quiet onClick={() => void act({ type: 'resolve_lane', lane })}>
                    Skip
                  </LaneBtn>
                )}
              </div>
            )}
            {contact && done && <span className="text-mute">done</span>}
          </div>
        );
      })}
    </div>
  );
}

/** A player's play mat, behind their half of the table. */
function Mat({ seat, top }: { seat: Seat; top: boolean }) {
  const name = useSocket((s) => s.table?.seats[seat]?.username);
  const url = useLookUrl(name, 'mat');
  if (!url) return null;
  return (
    <div
      aria-hidden
      data-testid={top ? 'mat-opp' : 'mat-me'}
      className={`pointer-events-none absolute inset-x-0 -z-10 h-1/2 bg-cover bg-center opacity-60 ${top ? 'top-0' : 'bottom-0'}`}
      style={{
        backgroundImage: `url(${url})`,
        maskImage: `linear-gradient(to ${top ? 'bottom' : 'top'}, #000 55%, transparent)`,
      }}
    />
  );
}

export function Board({ view, defs }: P) {
  const { me, opp, meId, oppId } = sides(view);
  const clear = () => {
    useTableUi.getState().select(null);
    const m = useTableUi.getState().mode;
    if (m.kind !== 'none') useTableUi.getState().setMode({ kind: 'none' });
  };
  return (
    <div
      className="table-felt relative isolate flex min-h-0 flex-1 flex-col justify-between gap-1 overflow-hidden px-3 py-2"
      onClick={clear}
      data-testid="board"
    >
      <Mat seat={oppId} top />
      <Mat seat={meId} top={false} />
      <Hand view={view} defs={defs} p={opp} seat={oppId} />
      <Support view={view} defs={defs} p={opp} seat={oppId} />
      <Adventure view={view} defs={defs} p={opp} seat={oppId} />
      <Lanes view={view} defs={defs} />
      <Adventure view={view} defs={defs} p={me} seat={meId} />
      <Support view={view} defs={defs} p={me} seat={meId} />
      <Hand view={view} defs={defs} p={me} seat={meId} />
      <Trays view={view} defs={defs} />
    </div>
  );
}
