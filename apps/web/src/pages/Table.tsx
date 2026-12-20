import { useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router';
import type { GameView } from '@contact/engine';
import { Board } from '../components/table/Board';
import { CardMenu } from '../components/table/CardMenu';
import { Dialogs } from '../components/table/Dialogs';
import { Trays } from '../components/table/Trays';
import { FxLayer } from '../components/table/Fx';
import { GameCard } from '../components/table/GameCard';
import { LogPanel, Preview, ResolutionZone, useCardNames } from '../components/table/Side';
import { btnGhost, btnPrimary } from '../components/ui';
import { useLook } from '../lib/appearance';
import { useSocket } from '../lib/socket';
import { act, useDefs, useTableUi } from '../lib/tableUi';
import { sides, type Defs, type Seat } from '../lib/tableModel';
import { useAuth } from '../lib/store';

const PHASES = [
  ['main', 'Main'],
  ['contact', 'Contact'],
  ['end', 'End'],
] as const;

/** Mulligan or keep: the only thing to do before the game starts. */
function Setup({ view, defs }: { view: GameView; defs: Defs }) {
  const { me } = sides(view);
  const waiting = me.ready;
  return (
    <div
      className="absolute inset-0 z-40 grid place-items-center bg-bg/80 backdrop-blur-sm"
      data-testid="setup"
    >
      <div className="pop-in max-w-[92%] rounded-2xl border border-line bg-surface p-6 text-center shadow-2xl">
        <h2 className="text-xl font-bold">Your opening hand</h2>
        <p className="mt-1 text-sm text-mute">
          {waiting
            ? 'Waiting for your opponent to decide…'
            : me.mulliganUsed
              ? 'You can keep this hand.'
              : 'Keep it, or take a mulligan: shuffle it back and draw a new hand. A mulligan is final.'}
        </p>
        <div className="my-5 flex flex-wrap justify-center gap-2">
          {me.hand.map((id) => (
            <GameCard key={id} view={view} defs={defs} id={id} noTap />
          ))}
        </div>
        {!waiting && (
          <div className="flex justify-center gap-3">
            <button className={btnPrimary} onClick={() => void act({ type: 'keep' })}>
              Keep
            </button>
            <button
              className={btnGhost}
              disabled={me.mulliganUsed}
              onClick={() => void act({ type: 'mulligan' })}
            >
              Mulligan
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** One sentence on why the game ended, written from the winner and loser (not just "who did what"). */
function reasonText(reason: string | undefined, winner: string, loser: string) {
  switch (reason) {
    case 'story-complete':
      return `${winner} completed their Story.`;
    case 'concede':
      return `${loser} conceded.`;
    case 'deck-out':
      return `${loser} ran out of cards.`;
    default:
      return reason ?? '';
  }
}

function Over({
  view,
  names,
  onRematch,
  onLeave,
}: {
  view: GameView;
  names: [string, string];
  onRematch(): void;
  onLeave(): void;
}) {
  const won = view.winner === view.viewer;
  const draw = view.winner === 'draw';
  return (
    <div
      className="absolute inset-0 z-40 grid place-items-center bg-bg/80 backdrop-blur-sm"
      data-testid="over"
    >
      <div className="pop-in rounded-2xl border border-line bg-surface p-8 text-center shadow-2xl">
        <h2 className="text-3xl font-extrabold" aria-label="Game over">
          {draw ? 'Draw' : won ? 'You win!' : `${names[view.winner as Seat]} wins`}
        </h2>
        {view.reason && !draw && (
          <p className="mt-2 text-mute" data-testid="over-reason">
            {reasonText(view.reason, names[view.winner as Seat], names[view.winner === 0 ? 1 : 0])}
          </p>
        )}
        <div className="mt-6 flex justify-center gap-3">
          <button className={btnPrimary} onClick={onRematch}>
            Rematch
          </button>
          <button className={btnGhost} onClick={onLeave}>
            Leave table
          </button>
        </div>
      </div>
    </div>
  );
}

function TopBar({ view, names }: { view: GameView; names: [string, string] }) {
  const send = useSocket((s) => s.send);
  const undo = useSocket((s) => s.game?.undo ?? null);
  const mode = useTableUi((s) => s.mode);
  const notice = useTableUi((s) => s.notice);
  const [leaving, setLeaving] = useState(false);
  const active = view.turn.active === view.viewer;
  const playing = view.status === 'playing';
  const next = { main: 'Go to Contact', contact: 'End Contact', end: 'Pass the turn' }[view.turn.phase];

  const modeText =
    mode.kind === 'arrow'
      ? 'Click the card to point the arrow at'
      : mode.kind === 'target'
        ? 'Click a card to make it a target'
        : mode.kind === 'adorn'
          ? 'Click one of your characters to put the Item on'
          : mode.kind === 'boost'
            ? 'Click the character this Scene should boost'
            : mode.kind === 'attach'
              ? 'Click the character to move the Item to'
              : mode.kind === 'token'
                ? `Click one of your characters to put the ${mode.name} on`
                : null;

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-surface/70 px-4 py-2">
      <div className="flex items-center gap-2" data-testid="turn-info">
        <span
          className={`rounded-full px-3 py-1 text-sm font-semibold ${active ? 'bg-accent text-bg' : 'bg-raised text-mute'}`}
        >
          {playing
            ? active
              ? 'Your turn'
              : `${names[view.turn.active]}'s turn`
            : view.status === 'setup'
              ? 'Setting up'
              : 'Game over'}
        </span>
        {playing && <span className="text-sm text-mute">Turn {view.turn.n}</span>}
      </div>
      {playing && (
        <ol className="flex items-center gap-1 text-xs" aria-label="Phase">
          {PHASES.map(([k, label]) => (
            <li
              key={k}
              aria-current={view.turn.phase === k ? 'step' : undefined}
              className={`rounded-full px-2.5 py-0.5 ${view.turn.phase === k ? 'bg-accent2/20 font-semibold text-accent2' : 'text-mute'}`}
            >
              {label}
            </li>
          ))}
        </ol>
      )}
      {playing && (
        <button
          className={`${btnPrimary} !px-3 !py-1.5 text-sm`}
          disabled={!active}
          onClick={() => void act({ type: 'next_phase' })}
          title={active ? undefined : 'Only the active player moves the turn on'}
        >
          {next} ▸
        </button>
      )}
      <div className="flex items-center gap-1.5">
        <button
          className={`${btnGhost} !px-3 !py-1.5 text-sm`}
          onClick={() => void act({ type: 'draw' })}
          title="Draw a card (D)"
          disabled={!playing}
        >
          Draw
        </button>
        <button
          className={`${btnGhost} !px-3 !py-1.5 text-sm`}
          onClick={() => void act({ type: 'roll', sides: 6 })}
          disabled={!playing}
          title="Roll a six-sided die"
        >
          Die
        </button>
        <button
          className={`${btnGhost} !px-3 !py-1.5 text-sm`}
          onClick={() => void act({ type: 'coin' })}
          disabled={!playing}
          title="Flip a coin"
        >
          Coin
        </button>
        <button
          className={`${btnGhost} !px-3 !py-1.5 text-sm`}
          onClick={() => useTableUi.getState().openDialog({ kind: 'token' })}
          disabled={!playing}
          title="Add a token (Treat, Present) to one of your characters"
        >
          Tokens
        </button>
        <button
          className={`${btnGhost} !px-3 !py-1.5 text-sm`}
          onClick={() => send({ t: 'game.undo' })}
          disabled={!playing || !!undo}
          title="Ask to take back your last moves"
        >
          Undo
        </button>
      </div>
      {modeText && (
        <span className="rounded-full bg-accent2/15 px-3 py-1 text-sm text-accent2" role="status">
          {modeText} · Esc to cancel
        </span>
      )}
      {!modeText && notice && Date.now() - notice.at < 4500 && (
        <span
          key={notice.at}
          className="pop-in rounded-full bg-raised px-3 py-1 text-sm text-mute"
          role="status"
        >
          {notice.text}
        </span>
      )}
      <div className="ml-auto flex items-center gap-2">
        <button
          className={`${btnGhost} !px-3 !py-1.5 text-sm`}
          onClick={() => useTableUi.getState().openDialog({ kind: 'help' })}
          aria-label="How the table works"
          title="How the table works"
        >
          ?
        </button>
        {leaving ? (
          <>
            <span className="text-sm text-mute">{playing ? 'Concede and leave?' : 'Leave?'}</span>
            <button
              className="rounded-lg bg-pink px-3 py-1.5 text-sm font-semibold text-bg"
              onClick={() => send({ t: 'table.leave' })}
            >
              Yes
            </button>
            <button className={`${btnGhost} !px-3 !py-1.5 text-sm`} onClick={() => setLeaving(false)}>
              No
            </button>
          </>
        ) : (
          <button className={`${btnGhost} !px-3 !py-1.5 text-sm`} onClick={() => setLeaving(true)}>
            {playing ? 'Concede' : 'Leave'}
          </button>
        )}
      </div>
    </div>
  );
}

function UndoBar({ view, names }: { view: GameView; names: [string, string] }) {
  const undo = useSocket((s) => s.game?.undo ?? null);
  const send = useSocket((s) => s.send);
  if (!undo) return null;
  const mine = undo.by === view.viewer;
  return (
    <div
      className="pop-in absolute left-1/2 top-16 z-40 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-accent/50 bg-surface px-4 py-2 text-sm shadow-xl"
      role="alert"
      data-testid="undo-bar"
    >
      {mine ? (
        <span>
          Waiting for {names[view.viewer === 0 ? 1 : 0]} to agree to undo {undo.steps} move
          {undo.steps === 1 ? '' : 's'}…
        </span>
      ) : (
        <>
          <span>
            {names[undo.by]} wants to undo {undo.steps} move{undo.steps === 1 ? '' : 's'}.
          </span>
          <button
            className={`${btnPrimary} !px-3 !py-1 text-sm`}
            onClick={() => send({ t: 'game.undo.respond', accept: true })}
          >
            Allow
          </button>
          <button
            className={`${btnGhost} !px-3 !py-1 text-sm`}
            onClick={() => send({ t: 'game.undo.respond', accept: false })}
          >
            Decline
          </button>
        </>
      )}
    </div>
  );
}

export function TablePage() {
  const { user, loaded } = useAuth();
  const { table, game, send } = useSocket();
  const defs = useDefs();
  const view = game?.view;
  const names = useMemo<[string, string]>(
    () => [table?.seats[0]?.username ?? 'Player 1', table?.seats[1]?.username ?? 'Player 2'],
    [table],
  );
  const nameOf = useCardNames(view ?? ({ cards: {} } as GameView), defs ?? new Map());

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select')) return;
      const ui = useTableUi.getState();
      if (e.key === 'Escape') {
        ui.select(null);
        ui.setMode({ kind: 'none' });
      } else if (e.key === 'd' || e.key === 'D') void act({ type: 'draw' });
      else if ((e.key === 't' || e.key === 'T') && ui.hovered) void act({ type: 'tap', card: ui.hovered });
      else if ((e.key === 'p' || e.key === 'P') && ui.hovered) void act({ type: 'ping', card: ui.hovered });
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const seatNames = table?.seats.map((x) => x?.username).join(',') ?? '';
  useEffect(() => {
    // everyone's table look (mat and sleeves), fetched once per player
    for (const n of seatNames.split(',')) if (n) void useLook.getState().load(n);
  }, [seatNames]);
  useEffect(() => () => useTableUi.setState({ selected: null, hovered: null, mode: { kind: 'none' } }), []);

  if (!loaded) return null;
  if (!user) return <Navigate to="/login" state={{ from: '/table' }} replace />;
  if (!table || table.phase === 'lobby') return <Navigate to="/play" replace />;
  if (!view || !defs)
    return (
      <div className="grid h-[60vh] place-items-center" data-testid="table-status">
        <div className="text-center">
          <div
            className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-line border-t-accent"
            aria-hidden
          />
          <p className="text-mute">Setting the table…</p>
        </div>
      </div>
    );

  const oppSeat = table.seats[view.viewer === 0 ? 1 : 0];
  return (
    <div
      className="relative flex flex-col"
      style={{
        height: 'calc(100vh - 3.5rem)',
        ['--cw' as string]: 'min(calc((100vh - 9rem) / 6.9), calc((100vw - 300px) / 11))',
      }}
      data-testid="table"
    >
      <p className="sr-only" data-testid="table-status">
        Turn {view.turn.n} · {view.status}
      </p>
      <TopBar view={view} names={names} />
      <div className="relative flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          {oppSeat && !oppSeat.connected && (
            <div className="bg-pink/15 px-4 py-1 text-center text-sm text-pink" role="status">
              {oppSeat.username} has disconnected. They can rejoin and pick up where they left off.
            </div>
          )}
          <Board view={view} defs={defs} />
        </div>
        <aside className="flex w-[290px] shrink-0 flex-col gap-3 border-l border-line bg-bg/40 p-3">
          <ResolutionZone view={view} defs={defs} />
          <LogPanel view={view} history={game.history} chat={game.chat} names={names} nameOf={nameOf} />
        </aside>
        <UndoBar view={view} names={names} />
        {view.status === 'setup' && <Setup view={view} defs={defs} />}
        {view.status === 'over' && (
          <Over
            view={view}
            names={names}
            onRematch={() => send({ t: 'table.rematch' })}
            onLeave={() => send({ t: 'table.leave' })}
          />
        )}
      </div>
      <CardMenu view={view} defs={defs} />
      <Dialogs view={view} defs={defs} />
      <Preview view={view} defs={defs} />
      <FxLayer viewer={view.viewer} />
    </div>
  );
}
