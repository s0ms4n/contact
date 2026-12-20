import { useState, type DragEvent, type ReactNode } from 'react';
import type { GameView, PlayerView } from '@contact/engine';
import { act, useTableUi } from '../../lib/tableUi';
import { defOf, inspirationOf, isHidden, sides, type Defs, type Seat } from '../../lib/tableModel';
import { CARD_MIME, CardBack, GameCard } from './GameCard';
import { STORY_WIDTH } from '../../lib/cards';
import { FloatMenu, type MenuItem } from './FloatMenu';
import { Trays } from './Trays';
import { useLookUrl } from '../../lib/appearance';
import { useSocket } from '../../lib/socket';
import { btnPrimary } from '../ui';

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

/**
 * A pile (deck, Scene Deck, Retirement): the card count, and a menu of what you can do with it. A pile can also have
 * a main click (the Scene Deck draws a Scene); its menu is then behind a small options button.
 */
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
  zone,
  onMain,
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
  zone: string;
  onMain?: () => void;
}) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const open = (e: { currentTarget: Element }) => setAnchor(e.currentTarget.getBoundingClientRect());
  const body = (
    <div className="relative" data-anchor={`${seat}-${zone}`} style={{ width: 'calc(var(--cw) * 0.62)' }}>
      <button
        className={`relative block w-full ${count ? '' : 'opacity-40'}`}
        aria-label={`${label}: ${count} card${count === 1 ? '' : 's'}`}
        title={onMain ? `Click to draw a ${scene ? 'Scene' : 'card'}` : undefined}
        onClick={(e) => (onMain ? onMain() : menu?.length && open(e))}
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
      {onMain && menu?.length ? (
        <button
          className="absolute -right-1.5 -top-1.5 z-10 grid h-5 w-5 place-items-center rounded-full bg-bg text-xs font-bold text-mute ring-1 ring-line hover:text-ink"
          aria-label={`${label} options`}
          onClick={open}
        >
          ⋯
        </button>
      ) : null}
    </div>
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

/** A dotted frame with a small label: where a kind of card is laid out. */
function Area({
  label,
  className = '',
  children,
  testid,
}: {
  label: string;
  className?: string;
  children: ReactNode;
  testid?: string;
}) {
  return (
    <section
      aria-label={label}
      data-testid={testid}
      className={`relative rounded-xl border-2 border-dashed border-line/70 px-2 pb-1.5 pt-3.5 ${className}`}
    >
      <span className="absolute -top-2.5 left-3 rounded bg-bg/90 px-1.5 text-[10px] font-bold uppercase tracking-[0.15em] text-mute">
        {label}
      </span>
      {children}
    </section>
  );
}

// Sizes, as multiples of the table card width.
const STORY_S = 0.7; // a Story card (it lies on its side, so it is 1.25 times as wide as it is scaled)
const PLAN_S = 0.5; // a Plan lying on its Story
const STORY_W = STORY_S * STORY_WIDTH;
const GAP = 0.1;
const MC_S = 0.62;
const cw = (n: number) => `calc(var(--cw) * ${n})`;

/** A card back lying on its side, as a Plan does. */
function SidewaysBack({ seat }: { seat: Seat }) {
  return (
    <div className="relative aspect-[88/63] w-full">
      <div
        className="absolute left-1/2 top-1/2"
        style={{ width: `${(63 / 88) * 100}%`, transform: 'translate(-50%, -50%) rotate(90deg)' }}
      >
        <CardBack seat={seat} />
      </div>
    </div>
  );
}

/**
 * The Story track: the four Story cards in a row with the Main Character standing at the Story they have reached
 * (it steps along one Story at a time when promoted), and each stage's Plan lying across the top of its Story, face
 * down until it is revealed.
 */
function StoryTrack({ view, defs, p, seat }: P & { p: PlayerView; seat: Seat }) {
  const mine = seat === view.viewer;
  const planH = (PLAN_S * STORY_WIDTH * 63) / 88; // height of a Plan lying down
  const storyH = (STORY_W * 63) / 88;
  const overlap = 0.18; // how much of a Plan's height tucks down over its Story
  const colH = planH * (1 - overlap) + storyH;
  const home = MC_S + GAP; // the Main Character's own spot, left of Stage I
  const colX = (stage: number) => home + (stage - 1) * (STORY_W + GAP);
  const mcX = p.stage === 0 ? 0 : colX(p.stage) - 0.22;
  return (
    <Area label="Story" testid={mine ? 'my-story' : 'opp-story'}>
      <div
        className="relative"
        style={{ width: cw(home + 4 * STORY_W + 3 * GAP), height: cw(Math.max(colH, MC_S * 1.4)) }}
      >
        <div
          className="absolute bottom-0 left-0 rounded-[6%/4.5%] border border-dashed border-line/60"
          style={{ width: cw(MC_S), aspectRatio: '63 / 88' }}
        />
        {p.stories.map((id, i) => {
          const stage = i + 1;
          const plan = p.plans[i];
          return (
            <div
              key={id}
              className={`absolute bottom-0 ${p.stage >= stage && p.stage !== stage ? 'opacity-50' : ''}`}
              style={{ left: cw(colX(stage)), width: cw(STORY_W), height: cw(colH) }}
            >
              <span className="absolute -top-1 right-0 z-20 rounded bg-bg/90 px-1 text-[10px] font-bold text-mute ring-1 ring-line">
                {['I', 'II', 'III', 'IV'][i]}
              </span>
              <DropZone
                label={`Plan ${stage}`}
                className="absolute left-[8%] top-0 z-10"
                onCard={(c) => mine && void act({ type: 'move', card: c, to: { zone: 'plan', stage } })}
              >
                <div
                  data-anchor={`${seat}-plan-${stage}`}
                  style={{ width: cw(PLAN_S * STORY_WIDTH) }}
                  data-testid={`${mine ? 'my' : 'opp'}-plan-${stage}`}
                  data-filled={plan ? '1' : '0'}
                >
                  {plan ? (
                    <SidewaysBack seat={seat} />
                  ) : (
                    <div className="aspect-[88/63] rounded-[3.6%/5%] border border-dashed border-line/60" />
                  )}
                </div>
              </DropZone>
              <div className="absolute bottom-0 left-0">
                <GameCard view={view} defs={defs} id={id} scale={STORY_S} noTap />
              </div>
            </div>
          );
        })}
        <div
          className="absolute bottom-0 z-30 transition-[left] duration-700 ease-in-out"
          style={{ left: cw(mcX) }}
          data-testid={mine ? 'my-mc' : 'opp-mc'}
          data-stage={p.stage}
        >
          <GameCard view={view} defs={defs} id={p.mainCharacter} scale={MC_S} noTap />
          <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 rounded bg-bg/90 px-1 text-[10px] font-bold text-mute ring-1 ring-line">
            MC
          </span>
        </div>
      </div>
    </Area>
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
            : [{ label: 'Draw a Scene', run: () => void act({ type: 'draw_scene' }) }]),
          { label: 'Reveal the top card', run: () => void act({ type: 'reveal_top', n: 1, zone }) },
          { label: 'Shuffle', run: () => void act({ type: 'shuffle', zone }) },
        ];
  const retire = p.retirement.at(-1);
  const n = p.scenes.length;
  return (
    <div className={`flex items-end justify-center gap-4 ${mine ? '' : 'flex-row-reverse'}`}>
      <StoryTrack view={view} defs={defs} p={p} seat={seat} />
      <Area
        label="Scenes"
        className="min-w-0 flex-1"
        testid={mine ? 'my-scenes-area' : 'opp-scenes-area'}
      >
        <div
          className="flex items-end"
          style={{ minHeight: cw(0.72 * 1.4) }}
          data-anchor={`${seat}-scenes`}
          data-testid={mine ? 'my-scenes' : 'opp-scenes'}
        >
          {p.scenes.map((id, i) => (
            <div
              key={id}
              className="shrink-0"
              style={{
                // overlap just as much as the room needs: each Scene is fully visible when there is space
                marginLeft: i
                  ? `min(${cw(0.08)}, calc((100% - ${cw(0.72 * n)}) / ${n - 1}))`
                  : 0,
              }}
            >
              <GameCard view={view} defs={defs} id={id} scale={0.72} />
            </div>
          ))}
          {!n && (
            <div
              className="aspect-[63/88] rounded-[5%/3.6%] border border-dashed border-line/60"
              style={{ width: cw(0.72) }}
            />
          )}
        </div>
      </Area>
      <div className="flex shrink-0 items-end gap-2">
        <Pile
          view={view}
          defs={defs}
          seat={seat}
          zone="deck"
          label="Deck"
          count={p.deck.length}
          mine={mine}
          menu={pileMenu('deck')}
        />
        <Pile
          view={view}
          defs={defs}
          seat={seat}
          zone="sceneDeck"
          scene
          label="Scene Deck"
          count={p.sceneDeck.length}
          mine={mine}
          menu={pileMenu('sceneDeck')}
          onMain={mine && p.sceneDeck.length ? () => void act({ type: 'draw_scene' }) : undefined}
        />
        <Pile
          view={view}
          defs={defs}
          seat={seat}
          zone="retirement"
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

/**
 * Your hand fans along the bottom edge, its lower part tucked off the table, and lifts when hovered. The opponent's hangs
 * from the top edge of the table, cut off by the screen rather than by the play area, with any cards they have shown
 * you face up. The cards overlap only as much as the width needs.
 */
function Hand({ view, defs, p, seat }: P & { p: PlayerView; seat: Seat }) {
  const mine = seat === view.viewer;
  const n = p.hand.length;
  const cardW = mine ? 1 : 0.62;
  const shownIds = p.hand.filter((id) => id !== '?');
  const allShown = mine && n > 0 && p.hand.every((id) => view.shown?.includes(id));
  const strip = 0.3; // how much of the opponent's hand hangs down into the table, in card widths
  const cards = p.hand.map((id, i) => (
    <div
      key={mine || id !== '?' ? id : `back-${i}`}
      className={
        mine
          ? 'shrink-0 transition-transform duration-150 hover:z-30 hover:-translate-y-[38%] hover:scale-110'
          : 'shrink-0'
      }
      style={{
        // overlap by whatever the width asks for, and never less than a sliver
        marginLeft: i ? `min(${cw(-0.1)}, calc((100% - ${cw(cardW * n)}) / ${n - 1}))` : 0,
        transform: mine ? `rotate(${(i - (n - 1) / 2) * 1.6}deg)` : undefined,
      }}
    >
      {mine || id !== '?' ? (
        <GameCard view={view} defs={defs} id={id} scale={mine ? 1 : 0.62} noTap={!mine} />
      ) : (
        <div style={{ width: cw(0.62) }}>
          <CardBack seat={seat} />
        </div>
      )}
    </div>
  ));
  if (!mine)
    return (
      <div
        className="pointer-events-none relative z-10 shrink-0"
        style={{ height: cw(strip) }}
        data-anchor={`${seat}-hand`}
        data-testid="opp-hand"
        aria-label={`Opponent's hand: ${n} card${n === 1 ? '' : 's'}${shownIds.length ? `, ${shownIds.length} shown` : ''}`}
      >
        <div className="absolute inset-x-0 bottom-0 flex justify-center">
          <div className="pointer-events-auto flex w-full justify-center px-3">{cards}</div>
        </div>
        {shownIds.length > 0 && (
          <span
            className="absolute bottom-0 left-3 rounded bg-bg/85 px-1.5 text-[10px] font-bold text-accent2 ring-1 ring-accent2/60"
            data-testid="opp-shown"
          >
            {shownIds.length} shown to you
          </span>
        )}
      </div>
    );
  return (
    <DropZone
      label="Your hand"
      onCard={(id) => void act({ type: 'move', card: id, to: { zone: 'hand' } })}
      className="relative z-20 shrink-0 px-3"
    >
      <button
        className="absolute left-3 top-0 z-40 rounded-lg bg-bg/80 px-2.5 py-1 text-xs font-medium ring-1 ring-line hover:bg-raised disabled:opacity-40"
        data-testid="reveal-hand"
        disabled={!n}
        title={allShown ? 'Hide your hand again' : 'Show every card in your hand to your opponent'}
        onClick={() => void act(allShown ? { type: 'reveal_hand', hide: true } : { type: 'reveal_hand' })}
      >
        {allShown ? 'Hide hand' : 'Reveal hand'}
      </button>
      <div
        className="flex w-full justify-center"
        style={{ height: cw(1.02) }}
        data-anchor={`${seat}-hand`}
        data-testid="my-hand"
      >
        {cards}
        {!n && <span className="px-4 py-6 text-sm text-mute">Your hand is empty</span>}
      </div>
    </DropZone>
  );
}

/**
 * Contact has begun and the opponent may still flip Scenes for Inspiration: they get this panel, and the player who
 * started Contact waits. Nothing can be settled until they are ready.
 */
function ContactWindow({ view }: { view: GameView }) {
  if (view.status !== 'playing' || view.turn.phase !== 'contact' || !view.contactWindow) return null;
  const active = view.turn.active === view.viewer;
  return (
    <div
      className="pop-in absolute left-1/2 top-[38%] z-40 w-[min(30rem,90%)] -translate-x-1/2 rounded-2xl border border-accent/50 bg-surface/95 p-4 text-center shadow-2xl backdrop-blur"
      role="status"
      data-testid="contact-window"
    >
      {active ? (
        <>
          <div className="font-semibold text-accent2">Contact has begun</div>
          <p className="mt-1 text-sm text-mute">
            Your opponent is choosing whether to flip Scenes to add Inspiration. You can settle the lanes once they
            are ready.
          </p>
        </>
      ) : (
        <>
          <div className="font-semibold text-accent2">Your opponent has started Contact</div>
          <p className="mt-1 text-sm text-mute">
            Flip your Scenes (click a Scene, then Boost) to add Inspiration. When you are done, tell them to go ahead.
          </p>
          <button className={`${btnPrimary} mt-3 !px-5 !py-2 text-sm`} data-testid="contact-ready" onClick={() => void act({ type: 'ready_contact' })}>
            Ready: settle Contact
          </button>
        </>
      )}
    </div>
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
  const contact = view.status === 'playing' && view.turn.phase === 'contact' && !view.contactWindow;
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
      className="table-felt relative isolate flex min-h-0 flex-1 flex-col overflow-hidden"
      onClick={clear}
      data-testid="board"
    >
      <Mat seat={oppId} top />
      <Mat seat={meId} top={false} />
      {/* the play area scrolls when the cards are scaled up past what fits */}
      <div className="flex min-h-0 flex-1 flex-col justify-between gap-1 overflow-y-auto overflow-x-hidden px-3 pb-1 pt-1">
        <Hand view={view} defs={defs} p={opp} seat={oppId} />
        <Support view={view} defs={defs} p={opp} seat={oppId} />
        <Adventure view={view} defs={defs} p={opp} seat={oppId} />
        <Lanes view={view} defs={defs} />
        <Adventure view={view} defs={defs} p={me} seat={meId} />
        <Support view={view} defs={defs} p={me} seat={meId} />
      </div>
      <Hand view={view} defs={defs} p={me} seat={meId} />
      <Trays view={view} defs={defs} />
      <ContactWindow view={view} />
    </div>
  );
}
