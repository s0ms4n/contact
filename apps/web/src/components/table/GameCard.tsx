import { memo, useRef, type DragEvent, type ReactNode } from 'react';
import type { GameView } from '@contact/engine';
import { STORY_WIDTH, foilTier, isLandscape } from '../../lib/cards';
import { act, useTableUi } from '../../lib/tableUi';
import { attachmentsOf, costOf, defOf, inspirationOf, isHidden, type Defs } from '../../lib/tableModel';
import { CardArt } from '../CardArt';
import { HoloCard } from '../HoloCard';
import { useLookUrl } from '../../lib/appearance';
import { useSocket } from '../../lib/socket';
import { useGlide, useTurnOver } from '../../lib/flip';

export const CARD_MIME = 'application/x-contact-card';

/**
 * A card back. With a seat it wears that player's sleeve (or Scene sleeve, for Scenes), if they have set one.
 */
export function CardBack({
  className = '',
  seat,
  scene = false,
}: {
  className?: string;
  seat?: 0 | 1;
  scene?: boolean;
}) {
  const name = useSocket((s) => (seat === undefined ? undefined : s.table?.seats[seat]?.username));
  const sleeve = useLookUrl(name, scene ? 'scene' : 'sleeve');
  return (
    <div
      className={`card-back relative aspect-[63/88] w-full overflow-hidden rounded-[5%/3.6%] border border-white/15 ${className}`}
      aria-label="Face-down card"
    >
      {sleeve ? (
        <img src={sleeve} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <div className="absolute inset-[7%] grid place-items-center rounded-[4%/3%] border border-white/20">
          <span
            className="text-[0.5em] font-black uppercase tracking-[0.25em] text-white/50"
            style={{ fontSize: 'calc(var(--cw) * 0.11)' }}
          >
            Contact
          </span>
        </div>
      )}
    </div>
  );
}

/** Small chips that sit on a card: effective Inspiration when changed, cost changes, counters. */
function Badges({ view, id, defs }: { view: GameView; id: string; defs: Defs }) {
  const c = view.cards[id];
  const d = defOf(defs, view, id);
  if (!c || !d) return null;
  const insp = inspirationOf(d, c);
  const modded = insp !== undefined && insp !== d.inspiration;
  const costNow = costOf(d, c);
  const costMod = costNow !== undefined && costNow !== d.cost;
  const markers = Object.entries(c.markers).filter(([k, n]) => n && k !== 'inspiration'); // Inspiration shows in its own badge
  if (!modded && !costMod && !markers.length) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[3%] z-10 flex flex-wrap justify-center gap-[3%] px-[3%]">
      {modded && (
        <span
          className={`rounded-full px-[7%] py-[1%] font-bold shadow ${(insp ?? 0) > (d.inspiration ?? 0) ? 'bg-accent2 text-bg' : 'bg-pink text-bg'}`}
          style={{ fontSize: 'calc(var(--cw) * 0.15)' }}
          title={c.mods.map((m) => m.label ?? 'modifier').join(', ')}
        >
          {insp} Insp
        </span>
      )}
      {costMod && (
        <span
          className="rounded-full bg-accent px-[7%] py-[1%] font-bold text-bg shadow"
          style={{ fontSize: 'calc(var(--cw) * 0.15)' }}
        >
          cost {costNow}
        </span>
      )}
      {markers.map(([k, n]) => (
        <span
          key={k}
          className="rounded-full bg-ink px-[7%] py-[1%] font-bold text-bg shadow"
          style={{ fontSize: 'calc(var(--cw) * 0.15)' }}
          title={k}
        >
          {k === 'counter' ? `● ${n}` : `${k.slice(0, 1).toUpperCase()}${n}`}
        </span>
      ))}
    </div>
  );
}

export interface GameCardProps {
  view: GameView;
  defs: Defs;
  id: string;
  /** Width as a multiple of the table card width. */
  scale?: number;
  /** Show the back even if the face is known (face-down Scenes and Plans). */
  back?: boolean;
  /** Skip the tap rotation, for places where cards never turn. */
  noTap?: boolean;
  /** Cards on this card (Items, Presents, Treats) are drawn peeking out behind it. */
  showAttached?: boolean;
  className?: string;
  children?: ReactNode;
}

export const GameCard = memo(function GameCard({
  view,
  defs,
  id,
  scale = 1,
  back,
  noTap,
  showAttached,
  className = '',
  children,
}: GameCardProps) {
  const c = view.cards[id];
  const def = defOf(defs, view, id);
  const mine = c?.owner === view.viewer;
  const selected = useTableUi((s) => s.selected === id);
  const modeKind = useTableUi((s) => s.mode.kind);
  const hidden = isHidden(id) || !c || !def;
  const faceDown = back || c?.faceDown || hidden;
  const attached = showAttached ? attachmentsOf(view, id) : [];
  const root = useRef<HTMLDivElement>(null);
  const face = useRef<HTMLDivElement>(null);
  useGlide(root, id, !hidden);
  useTurnOver(face, !!faceDown);
  // holding C while the pointer is over a card turns clicks into counters
  const counting = useTableUi((s) => s.counting && s.hovered === id) && mine && !hidden;
  const counters = c?.markers.inspiration ?? 0;
  const bump = (delta: number) => void act({ type: 'marker', card: id, key: 'inspiration', delta });

  const onClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (hidden) return;
    if (useTableUi.getState().counting && mine) return bump(e.shiftKey ? -1 : 1);
    if (e.altKey) return void act({ type: 'ping', card: id });
    pick(id, e.currentTarget.getBoundingClientRect());
  };
  const onDragStart = (e: DragEvent) => {
    if (!mine || hidden) return e.preventDefault();
    e.dataTransfer.setData(CARD_MIME, id);
    e.dataTransfer.effectAllowed = 'move';
    useTableUi.getState().select(null);
  };

  const onContext = (e: React.MouseEvent) => {
    if (!useTableUi.getState().counting || !mine || hidden) return;
    e.preventDefault();
    e.stopPropagation();
    bump(-1);
  };

  return (
    <div
      ref={root}
      onContextMenu={onContext}
      data-cid={hidden ? undefined : id}
      data-testid={hidden ? undefined : `card-${id}`}
      draggable={mine && !hidden}
      onDragStart={onDragStart}
      onClick={onClick}
      onMouseEnter={() => !hidden && !faceDown && useTableUi.getState().hover(id)}
      onMouseLeave={() => useTableUi.getState().hover(null)}
      className={`game-card relative isolate shrink-0 ${modeKind !== 'none' && !hidden ? 'cursor-crosshair' : 'cursor-pointer'} ${selected ? 'z-20' : ''} ${className}`}
      style={{ width: `calc(var(--cw) * ${def && isLandscape(def) ? scale * STORY_WIDTH : scale})` }}
      role={hidden ? undefined : 'button'}
      aria-label={
        hidden
          ? undefined
          : `${faceDown && !mine ? 'Face-down card' : (def?.name ?? 'card')}${c?.tapped ? ', tapped' : ''}`
      }
    >
      {/* Items and tokens peek out beside the character: a wide, clickable strip each, above the table but behind the card */}
      {attached.map((a, i) => (
        <div
          key={a}
          className="absolute top-0 z-0"
          style={{ left: `${24 + (i + 1) * 24}%`, width: '86%', transform: `translateY(-7%)` }}
        >
          <GameCard view={view} defs={defs} id={a} />
        </div>
      ))}
      <div
        className={`relative z-10 origin-center transition-transform duration-200 ease-out ${c?.tapped && !noTap ? 'rotate-[88deg]' : ''} ${selected ? '-translate-y-1 scale-[1.04]' : ''}`}
      >
        <div
          ref={face}
          className={`${def && isLandscape(def) ? 'rounded-[3.6%/5%]' : 'rounded-[5%/3.6%]'} transition-shadow ${selected ? 'ring-2 ring-accent2 shadow-[0_0_18px_rgba(94,234,212,0.55)]' : ''}`}
        >
          {faceDown || !def ? (
            mine && def && c?.faceDown ? (
              <div className="relative">
                <div className="opacity-60 saturate-50">
                  <CardArt card={def} />
                </div>
                <div className="absolute inset-0 grid place-items-center">
                  <CardBack className="opacity-85" seat={c?.owner} scene={def?.type === 'scene'} />
                </div>
              </div>
            ) : (
              <CardBack seat={c?.owner} scene={def?.type === 'scene'} />
            )
          ) : (
            <HoloCard tier={foilTier(def)} tilt={7} landscape={def ? isLandscape(def) : false}>
              <CardArt card={def} />
            </HoloCard>
          )}
        </div>
        {!faceDown && <Badges view={view} id={id} defs={defs} />}
        {mine && view.shown?.includes(id) && (
          <span
            className="pointer-events-none absolute left-[4%] top-[3%] z-20 rounded bg-bg/85 px-1 text-[10px] font-bold text-accent2 ring-1 ring-accent2/60"
            title="Your opponent can see this card"
            data-testid="shown-badge"
          >
            shown
          </span>
        )}
        {counting && (
          <div
            className="absolute inset-x-0 top-1/2 z-30 flex -translate-y-1/2 items-center justify-center gap-[6%]"
            data-testid="counter-controls"
          >
            <button
              aria-label="Remove 1 Inspiration"
              className="grid aspect-square w-[26%] place-items-center rounded-full bg-pink font-bold text-bg shadow-lg"
              style={{ fontSize: 'calc(var(--cw) * 0.2)' }}
              onClick={(e) => (e.stopPropagation(), bump(-1))}
            >
              −
            </button>
            <span
              className="grid min-w-[22%] place-items-center rounded-full bg-bg/90 px-2 py-0.5 font-bold ring-1 ring-line"
              style={{ fontSize: 'calc(var(--cw) * 0.18)' }}
            >
              {counters > 0 ? '+' : ''}
              {counters} Insp
            </span>
            <button
              aria-label="Add 1 Inspiration"
              className="grid aspect-square w-[26%] place-items-center rounded-full bg-accent2 font-bold text-bg shadow-lg"
              style={{ fontSize: 'calc(var(--cw) * 0.2)' }}
              onClick={(e) => (e.stopPropagation(), bump(1))}
            >
              +
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
});

/** What a click on a card does: finish a pending two-step action, or open the card's menu. */
export function pick(id: string, anchor?: DOMRect) {
  const ui = useTableUi.getState();
  const m = ui.mode;
  if (m.kind === 'arrow') {
    ui.setMode({ kind: 'none' });
    if (id !== m.from) void act({ type: 'arrow', from: m.from, to: id });
  } else if (m.kind === 'target') {
    ui.setMode({ kind: 'none' });
    void act({ type: 'resolve_target', entry: m.entry, target: id, on: true });
  } else if (m.kind === 'adorn') {
    ui.setMode({ kind: 'none' });
    void act({ type: 'play', card: m.card, target: id, force: true });
  } else if (m.kind === 'boost') {
    ui.setMode({ kind: 'none' });
    void act({ type: 'boost', scene: m.scene, target: id, amount: m.amount });
  } else if (m.kind === 'attach') {
    ui.setMode({ kind: 'none' });
    void act({ type: 'attach', card: m.card, to: id });
  } else if (m.kind === 'token') {
    ui.setMode({ kind: 'none' });
    void act({ type: 'create_token', number: m.number, to: id });
  } else {
    ui.select(ui.selected === id ? null : id, anchor);
  }
}
