import { useEffect, useMemo, useRef, useState } from 'react';
import { btnPrimary } from '../ui';
import type { GameView } from '@contact/engine';
import type { ChatMessage } from '@contact/shared';
import { CardArt } from '../CardArt';
import { act, useTableUi } from '../../lib/tableUi';
import { useSocket } from '../../lib/socket';
import type { EventBatch } from '../../lib/game';
import { defOf, describeEvent, type Defs, type Seat } from '../../lib/tableModel';
import { isLandscape } from '../../lib/cards';

/** The effects that are going off right now, and what they target. Cards stay where they are; this only shows them. */
export function ResolutionZone({ view, defs }: { view: GameView; defs: Defs }) {
  const setMode = useTableUi((s) => s.setMode);
  if (!view.resolving.length) {
    return (
      <div
        className="rounded-xl border border-dashed border-line/70 p-3 text-center text-xs text-mute"
        data-testid="resolution-empty"
      >
        Resolution zone
        <div className="mt-0.5 text-[11px]">Cards whose effects are going off appear here.</div>
      </div>
    );
  }
  return (
    <div className="space-y-2" data-testid="resolution">
      {view.resolving.map((r) => {
        const d = defOf(defs, view, r.card);
        const mine = r.by === view.viewer;
        return (
          <div
            key={r.id}
            className="pop-in rounded-xl border border-accent/40 bg-surface/90 p-2.5 shadow-lg"
            data-testid="resolution-entry"
          >
            <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-accent2">{r.label ?? 'Effect'}</span>
              <span className="text-mute">{mine ? 'you' : 'opponent'}</span>
            </div>
            <div className="flex flex-col items-center gap-2">
              {/* big enough to read the card's own text at a glance */}
              <div
                className="shrink-0"
                data-testid="resolution-card"
                style={{ width: d && isLandscape(d) ? '100%' : 214 }}
              >
                {d ? <CardArt card={d} size="full" /> : <div className="aspect-[63/88] rounded bg-raised" />}
              </div>
              <div className="w-full min-w-0">
                <div className="truncate text-sm font-semibold">{d?.name ?? 'Card'}</div>
                <div className="mt-1 text-[11px] uppercase tracking-wide text-mute">Targets</div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {r.targets.map((t) => (
                    <button
                      key={t}
                      className="relative w-9"
                      title="Click to remove this target"
                      onClick={() =>
                        mine && void act({ type: 'resolve_target', entry: r.id, target: t, on: false })
                      }
                    >
                      <TargetThumb view={view} defs={defs} id={t} />
                    </button>
                  ))}
                  {!r.targets.length && <span className="text-xs text-mute">none</span>}
                </div>
              </div>
            </div>
            {d?.text && (
              <p
                className="mt-2 whitespace-pre-line rounded-lg bg-bg/50 px-2 py-1.5 text-xs leading-relaxed text-ink/85"
                data-testid="resolution-text"
              >
                {d.text}
              </p>
            )}
            {mine && (
              <div className="mt-2 flex gap-2">
                <button
                  className="rounded-lg bg-raised px-2.5 py-1 text-xs hover:bg-line"
                  onClick={() => setMode({ kind: 'target', entry: r.id })}
                >
                  + Target
                </button>
                <button
                  className="ml-auto rounded-lg bg-accent px-2.5 py-1 text-xs font-semibold text-bg"
                  onClick={() => void act({ type: 'resolve_end', entry: r.id })}
                >
                  Done
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function TargetThumb({ view, defs, id }: { view: GameView; defs: Defs; id: string }) {
  const d = defOf(defs, view, id);
  return d ? <CardArt card={d} /> : <div className="aspect-[63/88] rounded bg-raised" />;
}

/** A large view of whichever visible card the pointer is over, so the text can always be read. */
export function Preview({ view, defs }: { view: GameView; defs: Defs }) {
  const id = useTableUi((s) => s.hovered);
  // a window over the table (browsing Retirement, say): the preview goes above it, out at the edge of the screen
  const dialog = useTableUi((s) => !!s.dialog);
  const [left, setLeft] = useState(false);
  useEffect(() => {
    if (!id) return;
    const el = document.querySelector(`[data-cid="${CSS.escape(id)}"]`)?.getBoundingClientRect();
    if (el) setLeft(el.left + el.width / 2 > (dialog ? innerWidth : innerWidth - 300) / 2);
  }, [id, dialog]);
  const d = defOf(defs, view, id);
  if (!id || !d) return null;
  // A Story card lies on its side, so it is drawn as wide as the others are tall: the same size on screen.
  const wide = isLandscape(d);
  return (
    <div
      className={`pointer-events-none fixed top-[5.5rem] ${dialog ? 'z-[70]' : 'z-30'} ${left ? 'left-4' : dialog ? 'right-4' : 'right-[300px] mr-4'}`}
      style={{ width: wide ? 'min(420px, 38vw)' : 300 }}
      data-testid="preview"
      aria-hidden
    >
      <div className="pop-in rounded-2xl p-1.5 shadow-2xl ring-1 ring-white/10">
        <CardArt card={d} size="full" />
      </div>
      {/* the card's text, big enough to read without squinting at the art */}
      <div
        className="mt-2 rounded-xl border border-line bg-surface/95 px-3.5 py-2.5 shadow-2xl backdrop-blur"
        data-testid="preview-text"
      >
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-semibold">{d.name}</span>
          <span className="shrink-0 text-xs capitalize text-mute">{d.type.replace('_', ' ')}</span>
        </div>
        {d.text ? (
          <p className="mt-1 whitespace-pre-line text-[15px] leading-snug text-ink/90">{d.text}</p>
        ) : (
          <p className="mt-1 text-sm text-mute">No card text.</p>
        )}
      </div>
    </div>
  );
}

/**
 * Remembers which card number each id had, so the log can still name a card after it has gone back into a hidden
 * zone. Returns a lookup for an id.
 */
export function useCardNames(view: GameView, defs: Defs) {
  const seen = useRef(new Map<string, string>());
  for (const c of Object.values(view.cards)) {
    const n = defs.get(c.number)?.name;
    if (n) seen.current.set(c.id, n);
  }
  return (id: string | undefined) => (id ? seen.current.get(id) : undefined);
}

export function LogPanel({
  view,
  history,
  chat,
  names,
  nameOf,
}: {
  view: GameView;
  history: EventBatch[];
  chat: ChatMessage[];
  names: [string, string];
  nameOf: (id: string | undefined) => string | undefined;
}) {
  const [tab, setTab] = useState<'log' | 'chat'>('log');
  const [seen, setSeen] = useState(chat.length);
  const [text, setText] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const lines = useMemo(() => {
    const out: { key: string; text: string; mine: boolean; turn: boolean }[] = [];
    for (const b of history) {
      // a played card also emits a plain move: keep only the "played" line
      const played = new Set(b.events.filter((e) => e.t === 'play').map((e) => e.card));
      b.events.forEach((e, i) => {
        if (e.t === 'move' && e.card && played.has(e.card)) return;
        const line = describeEvent(e, { who: (s) => (s === view.viewer ? 'You' : names[s]), name: nameOf });
        if (line)
          out.push({
            key: `${b.seq}-${i}`,
            text: line,
            mine: (e.p as Seat) === view.viewer,
            turn: e.t === 'turn',
          });
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history, view.viewer, names]);

  useEffect(() => {
    if (tab === 'chat') setSeen(chat.length);
  }, [tab, chat.length]);
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [lines.length, chat.length, tab]);
  const unread = tab === 'chat' ? 0 : Math.max(0, chat.length - seen);
  const send = () => {
    const t = text.trim();
    if (!t) return;
    useSocket.getState().send({ t: 'chat', text: t });
    setText('');
  };
  const tabBtn = (k: 'log' | 'chat', label: string, badge = 0) => (
    <button
      role="tab"
      aria-selected={tab === k}
      onClick={() => setTab(k)}
      className={`relative flex-1 rounded-lg px-3 py-1 text-sm ${tab === k ? 'bg-raised font-semibold' : 'text-mute hover:text-ink'}`}
    >
      {label}
      {badge > 0 && (
        <span className="ml-1.5 rounded-full bg-accent px-1.5 text-[11px] font-bold text-bg">{badge}</span>
      )}
    </button>
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col rounded-xl border border-line bg-surface/80">
      <div role="tablist" className="flex gap-1 p-1.5">
        {tabBtn('log', 'Log')}
        {tabBtn('chat', 'Chat', unread)}
      </div>
      <div
        ref={box}
        className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-2 text-[13px]"
        data-testid={tab === 'log' ? 'game-log' : 'chat-list'}
        aria-live="polite"
      >
        {tab === 'log' ? (
          lines.length ? (
            lines.map((l) => (
              <div
                key={l.key}
                className={
                  l.turn
                    ? 'mt-2 border-t border-line pt-1.5 font-semibold text-accent2'
                    : l.mine
                      ? 'text-ink'
                      : 'text-mute'
                }
              >
                {l.text}
              </div>
            ))
          ) : (
            <p className="text-mute">Moves will appear here.</p>
          )
        ) : chat.length ? (
          chat.map((m, i) => (
            <div key={i}>
              <span className={m.from === names[view.viewer] ? 'text-accent2' : 'text-pink'}>{m.from}</span>{' '}
              {m.text}
            </div>
          ))
        ) : (
          <p className="text-mute">Say hello.</p>
        )}
      </div>
      {tab === 'chat' && (
        <form
          className="flex gap-1.5 border-t border-line p-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={500}
            aria-label="Chat message"
            placeholder="Message…"
            className="min-w-0 flex-1 rounded-lg border border-line bg-bg/70 px-2.5 py-1.5 text-sm outline-none focus:border-accent"
          />
          <button className={`${btnPrimary} !px-3 !py-1.5 text-sm`} disabled={!text.trim()}>
            Send
          </button>
        </form>
      )}
    </div>
  );
}
