import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router';
import { api, ApiError } from '../lib/api';
import { SET_LABEL, loadCards, type Card } from '../lib/cards';
import { parseCollectionText, setProgress, type OwnedMap } from '../lib/collection';
import { loadUserCollection, useCollection } from '../lib/collectionStore';
import { useAuth } from '../lib/store';
import { GridSkeleton, Icon } from '../components/ui';
import { CardBrowser } from './Cards';

function Progress({ cards, owned }: { cards: Card[]; owned: OwnedMap }) {
  const p = useMemo(() => setProgress(cards, owned), [cards, owned]);
  const [open, setOpen] = useState(() => window.innerWidth >= 768);
  const rows = [...p].sort(([a], [b]) => a.localeCompare(b));
  const all = rows.reduce((t, [, v]) => ({ owned: t.owned + v.owned, total: t.total + v.total }), {
    owned: 0,
    total: 0,
  });
  const pct = all.total ? Math.round((all.owned / all.total) * 100) : 0;
  return (
    <section
      className="mb-3 rounded-xl border border-line bg-surface/80 px-4 py-3 backdrop-blur"
      aria-label="Collection progress"
    >
      <button
        className="flex w-full items-center gap-3 text-left"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <span className="text-sm font-semibold">Overall</span>
        <span className="h-2 flex-1 overflow-hidden rounded-full bg-raised">
          <span
            className="block h-full rounded-full bg-gradient-to-r from-accent to-accent2 transition-[width] duration-500"
            style={{ width: `${pct}%` }}
          />
        </span>
        <span className="text-sm text-mute">
          {all.owned} / {all.total} cards ({pct}%)
        </span>
        <span className={`text-mute transition-transform ${open ? 'rotate-180' : ''}`}>{Icon.chevron}</span>
      </button>
      {open && (
        <div className="mt-3 grid grid-cols-2 gap-x-5 gap-y-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {rows.map(([set, v]) => (
            <div key={set} title={SET_LABEL[set]}>
              <div className="flex justify-between text-xs text-mute">
                <span>{set}</span>
                <span className="tabular-nums">
                  {v.owned}/{v.total}
                </span>
              </div>
              <div className="mt-1 h-1 overflow-hidden rounded-full bg-raised">
                <div
                  className={`h-full rounded-full transition-[width] duration-500 ${v.owned === v.total ? 'bg-pink' : 'bg-gradient-to-r from-accent to-accent2'}`}
                  style={{ width: `${v.total ? (v.owned / v.total) * 100 : 0}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function ImportDialog({ onClose }: { onClose(): void }) {
  const importEntries = useCollection((s) => s.importEntries);
  const [text, setText] = useState('');
  const [mode, setMode] = useState<'add' | 'set'>('add');
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  const parsed = useMemo(() => parseCollectionText(text), [text]);
  const file = useRef<HTMLInputElement>(null);

  const run = async () => {
    setBusy(true);
    try {
      const entries = parsed.lines.slice(0, 5000);
      const r = await importEntries(
        mode,
        entries.map((l) => ({ number: l.number, qty: l.qty, foilQty: l.foilQty })),
      );
      setResult(
        `Imported ${r.applied} card${r.applied === 1 ? '' : 's'}.` +
          (r.unknownCount
            ? ` ${r.unknownCount} not recognised: ${r.unknown.slice(0, 8).join(', ')}${r.unknownCount > 8 ? '…' : ''}`
            : ''),
      );
      setText('');
    } catch {
      setResult('The import failed. Nothing was changed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal
      aria-label="Import cards"
    >
      <div
        className="w-full max-w-lg space-y-3 rounded-2xl border border-line bg-surface p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-lg font-bold">Import cards</h2>
        <p className="text-sm text-mute">
          One card per line: <code>BP01-C01,2,1</code> (number, copies, foil copies), <code>2x BP01-C01</code>{' '}
          or just the number. A header line is fine.
        </p>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={8}
          placeholder={'number,qty,foil\nBP01-C01,2,1\nBP01-C02,3'}
          className="w-full rounded-lg border border-line bg-bg/70 p-3 font-mono text-sm outline-none focus:border-accent"
          aria-label="Cards to import"
        />
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <input
            ref={file}
            type="file"
            accept=".csv,.txt,text/csv,text/plain"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f && f.size < 2_000_000) setText(await f.text());
              e.target.value = '';
            }}
          />
          <button
            className="rounded-md border border-line px-3 py-1.5 text-mute hover:text-ink"
            onClick={() => file.current?.click()}
          >
            Choose a file…
          </button>
          <label className="flex items-center gap-1.5 text-mute">
            <input type="radio" checked={mode === 'add'} onChange={() => setMode('add')} /> Add to what I have
          </label>
          <label className="flex items-center gap-1.5 text-mute">
            <input type="radio" checked={mode === 'set'} onChange={() => setMode('set')} /> Replace counts
          </label>
        </div>
        <p className="text-sm text-mute" aria-live="polite">
          {parsed.lines.length} card line{parsed.lines.length === 1 ? '' : 's'} found
          {parsed.skipped ? `, ${parsed.skipped} skipped` : ''}.
          {mode === 'set' && ' Cards not in the list are left alone.'}
        </p>
        {result && <p className="rounded-lg bg-accent2/10 px-3 py-2 text-sm text-accent2">{result}</p>}
        <div className="flex justify-end gap-2">
          <button className="rounded-md px-3 py-2 text-sm text-mute hover:text-ink" onClick={onClose}>
            Close
          </button>
          <button
            disabled={busy || parsed.lines.length === 0}
            onClick={() => void run()}
            className="rounded-md bg-gradient-to-r from-accent to-accent2 px-4 py-2 text-sm font-semibold text-bg disabled:opacity-40"
          >
            {busy ? 'Importing…' : 'Import'}
          </button>
        </div>
      </div>
    </div>
  );
}

function exportCsv(owned: OwnedMap) {
  const rows = [
    'number,qty,foil',
    ...[...owned]
      .sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
      .map(([n, o]) => `${n},${o.qty},${o.foilQty}`),
  ];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([rows.join('\n') + '\n'], { type: 'text/csv' }));
  a.download = 'contact-collection.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const Bar = ({ children }: { children: ReactNode }) => (
  <div className="mb-3 flex flex-wrap items-center gap-3">{children}</div>
);
const btn = 'rounded-md border border-line px-3 py-1.5 text-sm text-mute hover:text-ink';

/** Your own collection, editable. */
function MyCollection({ cards }: { cards: Card[] }) {
  const { mine, loaded, load, set } = useCollection();
  const user = useAuth((s) => s.user)!;
  const [importing, setImporting] = useState(false);
  const [visibility, setVisibility] = useState<'public' | 'private' | null>(null);
  useEffect(() => {
    void load();
    api<{ visibility: 'public' | 'private' }>('/api/me/settings').then(
      (r) => setVisibility(r.visibility),
      () => {},
    );
  }, [load]);
  if (!loaded) return <GridSkeleton />;

  const toggle = async () => {
    const next = visibility === 'private' ? 'public' : 'private';
    setVisibility(next);
    await api('/api/me/settings', { method: 'PUT', body: { visibility: next } }).catch(() =>
      setVisibility(visibility),
    );
  };
  return (
    <CardBrowser
      cards={cards}
      owned={mine}
      ownedFirst
      onSet={(n, o) => set(n, o)}
      extra={
        <>
          <Bar>
            <h1 className="mr-auto text-2xl font-bold">My collection</h1>
            <button className={btn} onClick={() => setImporting(true)}>
              Import…
            </button>
            <button className={btn} onClick={() => exportCsv(mine)} disabled={mine.size === 0}>
              Export CSV
            </button>
            {visibility && (
              <button
                className={btn}
                onClick={() => void toggle()}
                title="Private collections can only be seen by you"
              >
                <span className="flex items-center gap-1.5">
                  {visibility === 'public' ? Icon.eye : Icon.lock}
                  {visibility === 'public' ? 'Visible to other players' : 'Private'}
                </span>
              </button>
            )}
            <Link className={btn} to={`/collection/${encodeURIComponent(user.username)}`}>
              View as others see it
            </Link>
            <Link className={btn} to="/players">
              Browse other players
            </Link>
          </Bar>
          <Progress cards={cards} owned={mine} />
          {importing && <ImportDialog onClose={() => setImporting(false)} />}
        </>
      }
    />
  );
}

/** Someone else's collection, read-only. */
function TheirCollection({ cards, username }: { cards: Card[]; username: string }) {
  const user = useAuth((s) => s.user);
  const [data, setData] = useState<{ username: string; owned: OwnedMap } | 'missing' | null>(null);
  useEffect(() => {
    setData(null);
    loadUserCollection(username).then(setData, (e) =>
      setData(e instanceof ApiError && e.status === 404 ? 'missing' : 'missing'),
    );
  }, [username]);
  if (data === null) return <p className="p-8 text-center text-mute">Loading…</p>;
  if (data === 'missing')
    return (
      <p className="p-8 text-center text-mute">
        There is no public collection for “{username}”.{' '}
        {!user && (
          <Link
            to="/login"
            state={{ from: `/collection/${username}` }}
            className="text-accent2 hover:underline"
          >
            Sign in
          </Link>
        )}
      </p>
    );
  return (
    <CardBrowser
      cards={cards}
      owned={data.owned}
      ownedFirst
      extra={
        <>
          <Bar>
            <h1 className="mr-auto text-2xl font-bold">{data.username}’s collection</h1>
            <Link className={btn} to="/players">
              ◂ All players
            </Link>
          </Bar>
          <Progress cards={cards} owned={data.owned} />
        </>
      }
    />
  );
}

export function CollectionPage() {
  const { username } = useParams();
  const { user, loaded } = useAuth();
  const loc = useLocation();
  const [cards, setCards] = useState<Card[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    loadCards().then(setCards, () => setError(true));
  }, []);

  if (!loaded) return null;
  // A shared collection opens for anyone with the link; everything else needs an account.
  if (!user && !username) return <Navigate to="/login" state={{ from: loc.pathname }} replace />;
  if (error)
    return <p className="p-8 text-center text-mute">Could not load the cards. Is the server running?</p>;
  if (!cards) return <GridSkeleton />;
  if (user && (!username || username.toLowerCase() === user.username.toLowerCase()))
    return <MyCollection cards={cards} />;
  return <TheirCollection cards={cards} username={username!} />;
}
