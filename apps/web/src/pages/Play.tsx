import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { btnGhost, btnPrimary } from '../components/ui';
import { listDecks, type DeckSummary } from '../lib/decks';
import { useSocket } from '../lib/socket';
import { useAuth } from '../lib/store';
import type { SeatInfo } from '@contact/shared';

const LAST_DECK = 'contact.lastDeck';

function Avatar({ name, dim }: { name: string; dim?: boolean }) {
  return (
    <span
      className={`grid h-12 w-12 place-items-center rounded-full text-lg font-bold uppercase ${dim ? 'bg-raised text-mute' : 'bg-gradient-to-br from-accent to-accent2 text-bg'}`}
      aria-hidden
    >
      {name[0] ?? '?'}
    </span>
  );
}

function Seat({ seat, you, label }: { seat: SeatInfo | null; you: boolean; label: string }) {
  if (!seat) {
    return (
      <div
        className="flex flex-1 items-center gap-3 rounded-2xl border border-dashed border-line p-4"
        aria-label={`${label}: empty`}
      >
        <Avatar name="?" dim />
        <div>
          <div className="font-medium text-mute">Waiting for a player…</div>
          <div className="text-xs text-mute">Share the code or link above.</div>
        </div>
      </div>
    );
  }
  return (
    <div
      className="flex flex-1 items-center gap-3 rounded-2xl border border-line bg-surface/85 p-4 backdrop-blur"
      aria-label={`${label}: ${seat.username}`}
    >
      <Avatar name={seat.username} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate font-semibold">{seat.username}</span>
          {you && <span className="rounded-full bg-accent/20 px-2 py-0.5 text-xs text-accent">you</span>}
        </div>
        <div className="truncate text-sm text-mute">{seat.deckName ?? 'No deck chosen'}</div>
        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-mute">
          <span className={`h-1.5 w-1.5 rounded-full ${seat.connected ? 'bg-accent2' : 'bg-pink'}`} />
          {seat.connected ? 'Connected' : 'Disconnected'}
        </div>
      </div>
      <span
        className={`rounded-full px-3 py-1 text-sm font-medium ${seat.ready ? 'bg-accent2/15 text-accent2' : 'bg-raised text-mute'}`}
        role="status"
      >
        {seat.ready ? 'Ready' : 'Not ready'}
      </span>
    </div>
  );
}

function NoTable() {
  const send = useSocket((s) => s.send);
  const [code, setCode] = useState('');
  const clean = code.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
      <section className="flex flex-col rounded-2xl border border-line bg-surface/85 p-6 backdrop-blur">
        <h2 className="text-lg font-bold">Host a game</h2>
        <p className="mt-1 flex-1 text-sm text-mute">
          Create a table and send your friend the code or the invite link.
        </p>
        <button className={`${btnPrimary} mt-5`} onClick={() => send({ t: 'table.create' })}>
          Create a table
        </button>
      </section>
      <section className="flex flex-col rounded-2xl border border-line bg-surface/85 p-6 backdrop-blur">
        <h2 className="text-lg font-bold">Join a game</h2>
        <p className="mt-1 text-sm text-mute">Enter the code your friend sent you.</p>
        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (clean.length >= 3) send({ t: 'table.join', code: clean });
          }}
        >
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="ABCDE"
            aria-label="Table code"
            maxLength={12}
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-1 rounded-lg border border-line bg-bg/70 px-3 py-2 text-center text-lg font-semibold uppercase tracking-[0.3em] outline-none placeholder:tracking-normal placeholder:text-mute focus:border-accent"
          />
          <button className={btnPrimary} disabled={clean.length < 3}>
            Join
          </button>
        </form>
      </section>
    </div>
  );
}

function Lobby({ decks }: { decks: DeckSummary[] | null }) {
  const { table, send } = useSocket();
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const t = table!;
  const me = t.seats[t.you];
  const other = t.seats[t.you === 0 ? 1 : 0];

  // choose the deck you used last time, once, if it is still legal
  useEffect(() => {
    if (!decks || me?.deckName) return;
    const last = localStorage.getItem(LAST_DECK);
    const d = decks.find((x) => x.id === last && x.valid);
    if (d) send({ t: 'table.deck', deckId: d.id });
  }, [decks, me?.deckName, send]);

  const copy = async (what: 'code' | 'link') => {
    const text = what === 'code' ? t.code : `${location.origin}/join/${t.code}`;
    await navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(what);
    setTimeout(() => setCopied(null), 1500);
  };
  const chosen = useMemo(() => decks?.find((d) => d.name === me?.deckName), [decks, me?.deckName]);

  const status = !other
    ? 'Waiting for a friend to join…'
    : !me?.deckName
      ? 'Choose your deck.'
      : !me.ready
        ? 'Press Ready when you are set.'
        : !other.ready
          ? `Waiting for ${other.username} to get ready…`
          : 'Starting…';

  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-surface/85 p-5 backdrop-blur">
        <div>
          <div className="text-xs uppercase tracking-wide text-mute">Table code</div>
          <div
            className="text-3xl font-extrabold tracking-[0.25em]"
            aria-label="Table code"
            data-testid="table-code"
          >
            {t.code}
          </div>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <button className={btnGhost} onClick={() => void copy('code')}>
            {copied === 'code' ? 'Copied!' : 'Copy code'}
          </button>
          <button className={btnGhost} onClick={() => void copy('link')}>
            {copied === 'link' ? 'Copied!' : 'Copy invite link'}
          </button>
        </div>
      </section>

      <div className="flex flex-col gap-3 md:flex-row">
        <Seat seat={t.seats[0]} you={t.you === 0} label="Seat 1" />
        <Seat seat={t.seats[1]} you={t.you === 1} label="Seat 2" />
      </div>

      <section className="rounded-2xl border border-line bg-surface/85 p-5 backdrop-blur">
        <label className="block text-sm font-medium" htmlFor="deck-pick">
          Your deck
        </label>
        {decks && decks.length === 0 ? (
          <p className="mt-2 text-sm text-mute">
            You have no decks yet.{' '}
            <Link className="text-accent2 underline" to="/decks">
              Build one
            </Link>{' '}
            to play.
          </p>
        ) : (
          <select
            id="deck-pick"
            aria-label="Your deck"
            value={chosen?.id ?? ''}
            disabled={!decks}
            onChange={(e) => {
              if (!e.target.value) return;
              localStorage.setItem(LAST_DECK, e.target.value);
              send({ t: 'table.deck', deckId: e.target.value });
            }}
            className="mt-2 w-full rounded-lg border border-line bg-bg/70 px-3 py-2.5"
          >
            <option value="">{decks ? 'Choose a deck…' : 'Loading decks…'}</option>
            {decks?.map((d) => (
              <option key={d.id} value={d.id} disabled={!d.valid}>
                {d.name}
                {d.valid ? '' : ` (${d.issues.length} to fix)`}
              </option>
            ))}
          </select>
        )}
        {decks?.some((d) => !d.valid) && (
          <p className="mt-2 text-xs text-mute">
            Decks that are not legal yet cannot be played.{' '}
            <Link className="text-accent2 underline" to="/decks">
              Open the builder
            </Link>
            .
          </p>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button
          className={btnPrimary}
          disabled={!me?.deckName}
          onClick={() => send({ t: 'table.ready', ready: !me?.ready })}
          aria-pressed={!!me?.ready}
        >
          {me?.ready ? 'Not ready' : 'Ready'}
        </button>
        <button className={btnGhost} onClick={() => send({ t: 'table.leave' })}>
          Leave table
        </button>
        <span className="text-sm text-mute" role="status" aria-live="polite">
          {status}
        </span>
      </div>
    </div>
  );
}

export function PlayPage() {
  const { user, loaded } = useAuth();
  const { status, table } = useSocket();
  const [decks, setDecks] = useState<DeckSummary[] | null>(null);
  useEffect(() => {
    if (user) listDecks().then(setDecks, () => setDecks([]));
  }, [user]);

  if (!loaded) return null;
  if (!user) return <Navigate to="/login" state={{ from: '/play' }} replace />;
  if (table && table.phase !== 'lobby') return <Navigate to="/table" replace />;

  return (
    <div className="mx-auto max-w-3xl px-4 pb-16 pt-6">
      <h1 className="mb-5 text-2xl font-bold">Play</h1>
      {status !== 'open' && (
        <p className="mb-4 rounded-lg bg-raised px-3 py-2 text-sm text-mute" role="status">
          {status === 'denied' ? 'You need to sign in again.' : 'Connecting to the game server…'}
        </p>
      )}
      {table ? <Lobby decks={decks} /> : <NoTable />}
    </div>
  );
}

/** `/join/ABCDE`: an invite link. Joins the table, then shows the lobby. */
export function JoinPage() {
  const nav = useNavigate();
  const code = (useParams().code ?? '').toUpperCase();
  const { user, loaded } = useAuth();
  const { status, synced, table, error, send, dismissError } = useSocket();
  const [sent, setSent] = useState(false);

  useEffect(() => {
    // wait until the server has said whether we already sit somewhere
    if (!user || status !== 'open' || !synced || sent) return;
    setSent(true);
    if (!table) send({ t: 'table.join', code });
  }, [user, status, synced, sent, table, code, send]);
  useEffect(() => {
    if (table) nav('/play', { replace: true });
  }, [table, nav]);

  if (!loaded) return null;
  if (!user) return <Navigate to="/login" state={{ from: `/join/${code}` }} replace />;
  return (
    <div className="mx-auto max-w-md px-4 pt-16 text-center">
      {error ? (
        <>
          <p className="text-lg font-semibold">Could not join table {code}</p>
          <p className="mt-2 text-mute">{error.message}</p>
          <Link className={`${btnPrimary} mt-6 inline-block`} to="/play" onClick={dismissError}>
            Back to Play
          </Link>
        </>
      ) : (
        <p className="text-mute" role="status">
          Joining table {code}…
        </p>
      )}
    </div>
  );
}
