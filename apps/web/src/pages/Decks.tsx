import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { CardArt } from '../components/CardArt';
import { Modal, btnGhost, btnPrimary } from '../components/ui';
import { loadCards, type Card } from '../lib/cards';
import { emptyList, formatDeck, parseDeck, totalCards, ZONE_LIMIT } from '../lib/deck';
import { createDeck, deleteDeck, listDecks, timeAgo, type DeckSummary } from '../lib/decks';
import { useAuth } from '../lib/store';

function ImportDeck({
  defs,
  onClose,
  onCreated,
}: {
  defs: Map<string, Card>;
  onClose(): void;
  onCreated(id: string): void;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const parsed = useMemo(() => parseDeck(text, defs), [text, defs]);
  const n = totalCards(parsed.list);
  const go = async () => {
    setBusy(true);
    setErr('');
    try {
      const d = await createDeck(parsed.name ?? 'Imported deck', parsed.list);
      onCreated(d.id);
    } catch {
      setErr('Could not save the deck.');
      setBusy(false);
    }
  };
  return (
    <Modal title="Import a deck list" onClose={onClose} wide>
      <p className="text-sm text-mute">
        Paste a list such as <code>4 BP01-C01 Twilight Sparkle</code>, one card per line, with optional
        headings (Main Character, Main Deck, Scene Deck, Story Deck).
      </p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={10}
        aria-label="Deck list"
        placeholder={'# My deck\n\nMain Character\n1 BP01-RR01\n\nMain Deck\n4 BP01-C01'}
        className="w-full rounded-lg border border-line bg-bg/70 p-3 font-mono text-sm outline-none focus:border-accent"
      />
      <p className="text-sm text-mute" aria-live="polite">
        {n} card{n === 1 ? '' : 's'} found
        {parsed.unknown.length
          ? `, ${parsed.unknown.length} not recognised (${parsed.unknown.slice(0, 5).join(', ')}${parsed.unknown.length > 5 ? '…' : ''})`
          : ''}
        .
      </p>
      {err && <p className="text-sm text-pink">{err}</p>}
      <div className="flex justify-end gap-2">
        <button className={btnGhost} onClick={onClose}>
          Cancel
        </button>
        <button className={btnPrimary} disabled={busy || n === 0} onClick={() => void go()}>
          {busy ? 'Importing…' : 'Import'}
        </button>
      </div>
    </Modal>
  );
}

function DeckTile({
  deck,
  defs,
  onDuplicate,
  onDelete,
}: {
  deck: DeckSummary;
  defs: Map<string, Card>;
  onDuplicate(): void;
  onDelete(): void;
}) {
  const mc = deck.list.mainCharacter ? defs.get(deck.list.mainCharacter) : undefined;
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard?.writeText(formatDeck(deck.name, deck.list, defs)).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <li className="flex gap-4 rounded-2xl border border-line bg-surface/85 p-4 backdrop-blur transition-colors hover:border-accent/60">
      <Link to={`/decks/${deck.id}`} className="w-24 shrink-0" aria-label={`Open ${deck.name}`}>
        {mc ? (
          <CardArt card={mc} />
        ) : (
          <div className="grid aspect-[63/88] place-items-center rounded-[5%/3.6%] border border-dashed border-line text-center text-xs text-mute">
            No Main Character
          </div>
        )}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col">
        <Link to={`/decks/${deck.id}`} className="truncate text-lg font-semibold hover:text-accent2">
          {deck.name}
        </Link>
        <div className="mt-0.5 text-xs text-mute">Updated {timeAgo(deck.updatedAt)}</div>
        <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
          <span
            className={`rounded-full px-2.5 py-0.5 font-medium ${deck.valid ? 'bg-accent2/15 text-accent2' : 'bg-pink/15 text-pink'}`}
          >
            {deck.valid ? 'Ready to play' : `${deck.issues.length} to fix`}
          </span>
          <span className="rounded-full bg-raised px-2.5 py-0.5 text-mute">
            {deck.list.main.length}/{ZONE_LIMIT.main} · {deck.list.scene.length}/{ZONE_LIMIT.scene} ·{' '}
            {deck.list.story.length}/{ZONE_LIMIT.story}
          </span>
        </div>
        <div className="mt-auto flex flex-wrap gap-1.5 pt-3">
          <Link to={`/decks/${deck.id}`} className={btnGhost}>
            Edit
          </Link>
          <button className={btnGhost} onClick={onDuplicate}>
            Duplicate
          </button>
          <button className={btnGhost} onClick={() => void copy()}>
            {copied ? 'Copied!' : 'Copy list'}
          </button>
          <button className={`${btnGhost} hover:text-pink`} onClick={onDelete}>
            Delete
          </button>
        </div>
      </div>
    </li>
  );
}

export function DecksPage() {
  const { user, loaded } = useAuth();
  const nav = useNavigate();
  const [decks, setDecks] = useState<DeckSummary[] | null>(null);
  const [cards, setCards] = useState<Card[] | null>(null);
  const [error, setError] = useState(false);
  const [importing, setImporting] = useState(false);
  const [deleting, setDeleting] = useState<DeckSummary | null>(null);
  const defs = useMemo(() => new Map((cards ?? []).map((c) => [c.number, c])), [cards]);

  useEffect(() => {
    if (!user) return;
    Promise.all([listDecks(), loadCards()]).then(
      ([d, c]) => (setDecks(d), setCards(c)),
      () => setError(true),
    );
  }, [user]);

  const create = useCallback(async () => {
    const d = await createDeck('New deck', emptyList());
    nav(`/decks/${d.id}`);
  }, [nav]);

  if (!loaded) return null;
  if (!user) return <Navigate to="/login" state={{ from: '/decks' }} replace />;
  if (error) return <p className="p-8 text-center text-mute">Could not load your decks.</p>;

  return (
    <div className="mx-auto max-w-5xl px-4 pb-16 pt-6">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-bold">My decks</h1>
        <button className={btnGhost} onClick={() => setImporting(true)} disabled={!cards}>
          Import list…
        </button>
        <button className={btnPrimary} onClick={() => void create()}>
          New deck
        </button>
      </div>

      {!decks || !cards ? (
        <ul className="grid gap-4 md:grid-cols-2" aria-busy>
          {[0, 1].map((i) => (
            <li key={i} className="h-44 animate-pulse rounded-2xl bg-surface" />
          ))}
        </ul>
      ) : decks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line p-12 text-center">
          <p className="text-lg font-semibold">No decks yet</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-mute">
            A deck is 1 Main Character, 50 Main Deck cards, 15 Scenes and 4 Story cards. Build one from
            scratch, or paste a list from a friend.
          </p>
          <button className={`${btnPrimary} mt-5`} onClick={() => void create()}>
            Build your first deck
          </button>
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {decks.map((d) => (
            <DeckTile
              key={d.id}
              deck={d}
              defs={defs}
              onDuplicate={async () => {
                const c = await createDeck(`${d.name} (copy)`.slice(0, 60), d.list);
                setDecks((x) => [c, ...(x ?? [])]);
              }}
              onDelete={() => setDeleting(d)}
            />
          ))}
        </ul>
      )}

      {importing && (
        <ImportDeck defs={defs} onClose={() => setImporting(false)} onCreated={(id) => nav(`/decks/${id}`)} />
      )}
      {deleting && (
        <Modal title="Delete this deck?" onClose={() => setDeleting(null)}>
          <p className="text-sm text-mute">
            “{deleting.name}” will be removed for good. Your collection is not affected.
          </p>
          <div className="flex justify-end gap-2">
            <button className={btnGhost} onClick={() => setDeleting(null)}>
              Cancel
            </button>
            <button
              className="rounded-md bg-pink px-4 py-2 text-sm font-semibold text-bg"
              onClick={async () => {
                await deleteDeck(deleting.id);
                setDecks((x) => (x ?? []).filter((y) => y.id !== deleting.id));
                setDeleting(null);
              }}
            >
              Delete deck
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
