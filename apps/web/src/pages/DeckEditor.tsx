import { validateDeck, type DeckList } from '@contact/engine';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { CardArt } from '../components/CardArt';
import { CardDetail } from '../components/CardDetail';
import { StorySection } from '../components/Story';
import { Icon, Modal, btnGhost, btnPrimary, GridSkeleton } from '../components/ui';
import { isLandscape, loadCards, type Card } from '../lib/cards';
import { useCollection } from '../lib/collectionStore';
import {
  ZONES,
  ZONE_LABEL,
  ZONE_LIMIT,
  ZONE_TYPES,
  addCard,
  canAdd,
  chooseStoryLine,
  costCurve,
  countsOf,
  formatDeck,
  parseDeck,
  removeOne,
  shortfall,
  storyLines,
  totalCards,
  typeCounts,
  type Zone,
} from '../lib/deck';
import { listDecks, saveDeck, saveDeckOnExit, type DeckSummary } from '../lib/decks';
import { useAuth } from '../lib/store';
import { CardBrowser } from './Cards';

const stepBtn =
  'grid h-6 w-6 place-items-center rounded bg-raised text-sm hover:bg-line disabled:cursor-not-allowed disabled:opacity-30';

/** Rows for one zone: unique cards sorted by cost then name, with a count and − / + buttons. */
function ZoneSection({
  zone,
  list,
  defs,
  onAdd,
  onRemove,
  onOpen,
}: {
  zone: Zone;
  list: DeckList;
  defs: Map<string, Card>;
  onAdd(c: Card): void;
  onRemove(n: string): void;
  onOpen(c: Card): void;
}) {
  const numbers = zone === 'mainCharacter' ? (list.mainCharacter ? [list.mainCharacter] : []) : list[zone];
  const rows = useMemo(() => {
    const m = new Map<string, number>();
    for (const n of numbers) m.set(n, (m.get(n) ?? 0) + 1);
    return [...m]
      .map(([n, k]) => ({ card: defs.get(n), n, k }))
      .sort(
        (a, b) =>
          (a.card?.cost ?? 99) - (b.card?.cost ?? 99) ||
          (a.card?.name ?? a.n).localeCompare(b.card?.name ?? b.n),
      );
  }, [numbers, defs]);
  const limit = zone === 'mainCharacter' ? 1 : ZONE_LIMIT[zone];
  const full = numbers.length === limit;
  return (
    <section aria-label={ZONE_LABEL[zone]}>
      <h3 className="mb-1 flex items-baseline justify-between text-xs font-semibold uppercase tracking-wide text-mute">
        {ZONE_LABEL[zone]}
        <span className={full ? 'text-accent2' : numbers.length > limit ? 'text-pink' : ''}>
          {numbers.length}/{limit}
        </span>
      </h3>
      <div className="mb-2 h-1 overflow-hidden rounded-full bg-raised">
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${full ? 'bg-accent2' : 'bg-accent'}`}
          style={{ width: `${Math.min(100, (numbers.length / limit) * 100)}%` }}
        />
      </div>
      {rows.length === 0 ? (
        <p className="px-1 pb-2 text-sm text-mute">
          {zone === 'mainCharacter' ? 'Pick a Main Character from the list.' : 'Nothing here yet.'}
        </p>
      ) : (
        <ul className="space-y-0.5">
          {rows.map(({ card, n, k }) => (
            <li key={n} className="group flex items-center gap-2 rounded-lg px-1 py-0.5 hover:bg-raised/60">
              {card ? (
                <button
                  className={`${isLandscape(card) ? 'w-11' : 'w-8'} shrink-0`}
                  onClick={() => onOpen(card)}
                  aria-label={`View ${card.name}`}
                >
                  <CardArt card={card} />
                </button>
              ) : (
                <span className="w-8 shrink-0" />
              )}
              <button className="min-w-0 flex-1 text-left" onClick={() => card && onOpen(card)}>
                <span className="block truncate text-sm">{card?.name ?? n}</span>
                <span className="block text-xs text-mute">{n}</span>
              </button>
              {card?.cost !== undefined && (
                <span className="rounded-full bg-raised px-2 text-xs text-mute" title="Harmony cost">
                  {card.cost}
                </span>
              )}
              <div className="flex items-center gap-1">
                <button
                  className={stepBtn}
                  onClick={() => onRemove(n)}
                  aria-label={`Remove one ${card?.name ?? n}`}
                >
                  −
                </button>
                <span className="w-5 text-center text-sm tabular-nums">{k}</span>
                <button
                  className={stepBtn}
                  disabled={!card || zone === 'mainCharacter' || !canAdd(list, card, defs).ok}
                  onClick={() => card && onAdd(card)}
                  aria-label={`Add one ${card?.name ?? n}`}
                >
                  +
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Room for the tallest bar: the chart is h-20 (80px), less the count above the bar. */
const BAR_PX = 58;

function Stats({ list, defs }: { list: DeckList; defs: Map<string, Card> }) {
  const curve = costCurve(list, defs);
  const max = Math.max(1, ...curve);
  const t = typeCounts(list, defs);
  return (
    <section aria-label="Deck statistics" className="rounded-xl border border-line p-3">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-mute">Cost curve</h3>
      <div className="flex h-20 items-end gap-1.5">
        {curve.map((k, i) => (
          <div
            key={i}
            className="flex flex-1 flex-col items-center justify-end gap-1"
            title={`${k} card${k === 1 ? '' : 's'} costing ${i === curve.length - 1 ? `${i}+` : i}`}
          >
            <span className="text-[10px] text-mute">{k || ''}</span>
            <div
              className="w-full rounded-t bg-gradient-to-t from-accent to-accent2 transition-[height] duration-300"
              data-testid="curve-bar"
              data-count={k}
              // pixels, not a percentage: the column has no fixed height of its own, so a percentage collapsed every bar
              style={{ height: k ? Math.max(3, Math.round((k / max) * BAR_PX)) : 0 }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1.5 text-[10px] text-mute">
        {curve.map((_, i) => (
          <span key={i} className="flex-1 text-center">
            {i === curve.length - 1 ? `${i}+` : i}
          </span>
        ))}
      </div>
      <p className="mt-3 text-xs text-mute">
        {t.character} Characters · {t.event} Events · {t.item} Items
      </p>
    </section>
  );
}

function Editor({ deck, cards }: { deck: DeckSummary; cards: Card[] }) {
  const defs = useMemo(() => new Map(cards.map((c) => [c.number, c])), [cards]);
  const { mine, load, loaded } = useCollection();
  useEffect(() => void load().catch(() => {}), [load]);

  const [name, setName] = useState(deck.name);
  const [list, setList] = useState<DeckList>(deck.list);
  const [status, setStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const [open, setOpen] = useState<Card | null>(null);
  const [panel, setPanel] = useState(() => window.innerWidth >= 1024);
  const [dialog, setDialog] = useState<'import' | 'export' | null>(null);
  const [note, setNote] = useState('');

  const dirty = useRef(false);
  /** Bumped on every edit, so a finished save can tell whether newer edits arrived while it was in flight. */
  const version = useRef(0);
  const latest = useRef({ name, list });
  latest.current = { name, list };
  const title = () => name.trim().slice(0, 60) || 'Untitled deck';

  const edit = useCallback((fn: (l: DeckList) => DeckList) => {
    dirty.current = true;
    version.current++;
    setList(fn);
  }, []);

  const save = useCallback(async () => {
    const sent = latest.current;
    const sentVersion = version.current;
    setStatus('saving');
    try {
      await saveDeck(deck.id, sent.name.trim().slice(0, 60) || 'Untitled deck', sent.list);
      if (version.current === sentVersion) {
        dirty.current = false;
        setStatus('saved');
      }
    } catch {
      setStatus('error');
    }
  }, [deck.id]);

  // autosave shortly after the last change
  useEffect(() => {
    if (!dirty.current) return;
    setStatus('saving');
    const t = setTimeout(() => void save(), 800);
    return () => clearTimeout(t);
  }, [name, list, save]);

  // never lose a pending change when the page or the route goes away
  useEffect(() => {
    const flush = () =>
      dirty.current &&
      saveDeckOnExit(
        deck.id,
        latest.current.name.trim().slice(0, 60) || 'Untitled deck',
        latest.current.list,
      );
    const vis = () => document.visibilityState === 'hidden' && flush();
    document.addEventListener('visibilitychange', vis);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', vis);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [deck.id]);

  const issues = useMemo(() => validateDeck(list, defs), [list, defs]);
  const counts = useMemo(() => countsOf(list), [list]);
  const lines = useMemo(() => storyLines(cards), [cards]);
  const missing = useMemo(
    () => (loaded ? shortfall(list, mine, cards, defs) : []),
    [list, mine, cards, defs, loaded],
  );
  const total = totalCards(list);

  const add = useCallback((c: Card) => edit((l) => addCard(l, c, defs)), [edit, defs]);
  const remove = useCallback((n: string) => edit((l) => removeOne(l, n)), [edit]);

  const tileAction = (c: Card) => {
    const n = counts.get(c.number) ?? 0;
    const check = canAdd(list, c, defs);
    const isMain = c.type === 'main_character';
    if (isMain) {
      return n ? (
        <div className="rounded-md bg-accent2/15 py-1 text-center text-sm font-medium text-accent2">
          ✓ Main Character
        </div>
      ) : (
        <button
          className="w-full rounded-md bg-accent/20 py-1 text-sm hover:bg-accent/35"
          onClick={() => add(c)}
        >
          Set as Main Character
        </button>
      );
    }
    if (n === 0) {
      return (
        <button
          className="w-full rounded-md bg-accent/20 py-1 text-sm hover:bg-accent/35 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-accent/20"
          disabled={!check.ok}
          title={check.ok ? undefined : check.reason}
          onClick={() => add(c)}
        >
          + Add
        </button>
      );
    }
    return (
      <div className="flex items-center justify-between gap-1" title={check.ok ? undefined : check.reason}>
        <button className={stepBtn} onClick={() => remove(c.number)} aria-label={`Remove one ${c.name}`}>
          −
        </button>
        <span className="text-sm font-medium tabular-nums">{n} in deck</span>
        <button
          className={stepBtn}
          disabled={!check.ok}
          onClick={() => add(c)}
          aria-label={`Add one ${c.name}`}
        >
          +
        </button>
      </div>
    );
  };

  const statusText = { saved: 'Saved', saving: 'Saving…', error: 'Not saved' }[status];
  return (
    <div className="mx-auto max-w-[1700px] lg:grid lg:grid-cols-[400px_1fr]">
      <aside
        className="border-line bg-surface/70 backdrop-blur lg:sticky lg:top-14 lg:h-[calc(100vh-3.5rem)] lg:overflow-y-auto lg:border-r"
        aria-label="Deck"
      >
        <div className="space-y-3 p-4">
          <div className="flex items-center gap-2">
            <Link to="/decks" className="text-sm text-mute hover:text-ink" aria-label="Back to my decks">
              ← Decks
            </Link>
            <span
              className={`ml-auto flex items-center gap-1.5 text-xs ${status === 'error' ? 'text-pink' : 'text-mute'}`}
              role="status"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${status === 'saved' ? 'bg-accent2' : status === 'saving' ? 'animate-pulse bg-accent' : 'bg-pink'}`}
              />
              {statusText}
              {status === 'error' && (
                <button className="underline" onClick={() => void save()}>
                  Retry
                </button>
              )}
            </span>
            <button
              className="text-mute lg:hidden"
              onClick={() => setPanel((o) => !o)}
              aria-expanded={panel}
              aria-label="Show or hide the deck"
            >
              <span className={`block transition-transform ${panel ? 'rotate-180' : ''}`}>
                {Icon.chevron}
              </span>
            </button>
          </div>
          <input
            value={name}
            onChange={(e) => {
              dirty.current = true;
              version.current++;
              setName(e.target.value);
            }}
            onBlur={() => !name.trim() && setName('Untitled deck')}
            maxLength={60}
            aria-label="Deck name"
            className="w-full rounded-lg border border-transparent bg-transparent px-2 py-1 text-xl font-bold outline-none hover:border-line focus:border-accent"
          />
          <div
            className={`rounded-lg px-3 py-2 text-sm ${issues.length === 0 ? 'bg-accent2/10 text-accent2' : 'bg-raised text-mute'}`}
            role="status"
            aria-live="polite"
          >
            {issues.length === 0 ? (
              <strong>Ready to play ✓</strong>
            ) : (
              <>
                <strong className="text-ink">{total} cards</strong> · {issues.length} thing
                {issues.length === 1 ? '' : 's'} to fix
              </>
            )}
          </div>
        </div>

        {panel && (
          <div className="space-y-4 px-4 pb-6">
            {ZONES.map((z) =>
              z === 'story' ? (
                <StorySection
                  key={z}
                  list={list}
                  defs={defs}
                  lines={lines}
                  onChoose={(l) => edit((x) => chooseStoryLine(x, l))}
                  onRemove={remove}
                  onOpen={setOpen}
                />
              ) : (
                <ZoneSection
                  key={z}
                  zone={z}
                  list={list}
                  defs={defs}
                  onAdd={add}
                  onRemove={remove}
                  onOpen={setOpen}
                />
              ),
            )}

            {issues.length > 0 && (
              <section className="rounded-xl border border-line p-3" aria-label="Deck problems">
                <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-mute">To fix</h3>
                <ul className="space-y-1 text-sm text-mute">
                  {issues.map((i, k) => (
                    <li key={k} className="flex gap-2">
                      <span className="text-pink">•</span>
                      {i.message}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {missing.length > 0 && (
              <details className="rounded-xl border border-line p-3 text-sm">
                <summary className="cursor-pointer text-mute">
                  <span className="text-ink">{missing.reduce((t, m) => t + (m.need - m.have), 0)}</span> cards
                  not in your collection
                </summary>
                <ul className="mt-2 space-y-0.5 text-mute">
                  {missing.map((m) => (
                    <li key={m.key} className="flex justify-between gap-2">
                      <span className="truncate">{m.name}</span>
                      <span className="shrink-0">
                        {m.have}/{m.need}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-mute">
                  You can still save and edit it. This is just a reminder.
                </p>
              </details>
            )}

            <Stats list={list} defs={defs} />

            <div className="flex flex-wrap gap-2">
              <button className={btnGhost} onClick={() => setDialog('export')}>
                Copy list
              </button>
              <button className={btnGhost} onClick={() => setDialog('import')}>
                Replace from list…
              </button>
              <button
                className={`${btnGhost} hover:text-pink`}
                onClick={() => edit(() => ({ mainCharacter: null, main: [], scene: [], story: [] }))}
                disabled={total === 0}
              >
                Clear deck
              </button>
            </div>
          </div>
        )}
      </aside>

      <div className="min-w-0">
        <CardBrowser
          cards={cards}
          owned={loaded ? mine : undefined}
          tileAction={tileAction}
          zones={ZONES.map((z) => ({
            label: z === 'main' ? 'Main Deck' : ZONE_LABEL[z],
            types: ZONE_TYPES[z],
          }))}
          detailExtra={(c) => <div className="rounded-lg border border-line p-3">{tileAction(c)}</div>}
        />
      </div>

      {open && (
        <CardDetail
          card={open}
          onClose={() => setOpen(null)}
          onStep={() => {}}
          extra={<div className="rounded-lg border border-line p-3">{tileAction(open)}</div>}
        />
      )}

      {dialog === 'export' && (
        <Modal title="Deck list" onClose={() => setDialog(null)} wide>
          <textarea
            readOnly
            value={formatDeck(title(), list, defs)}
            rows={14}
            aria-label="Deck list text"
            className="w-full rounded-lg border border-line bg-bg/70 p-3 font-mono text-sm"
            onFocus={(e) => e.currentTarget.select()}
          />
          <div className="flex justify-end gap-2">
            <button className={btnGhost} onClick={() => setDialog(null)}>
              Close
            </button>
            <button
              className={btnPrimary}
              onClick={async () => {
                await navigator.clipboard?.writeText(formatDeck(title(), list, defs)).catch(() => {});
                setNote('Copied to the clipboard.');
                setDialog(null);
                setTimeout(() => setNote(''), 2500);
              }}
            >
              Copy
            </button>
          </div>
        </Modal>
      )}
      {dialog === 'import' && (
        <ReplaceDialog
          defs={defs}
          onClose={() => setDialog(null)}
          onApply={(l, n) => {
            edit(() => l);
            if (n) setName(n);
            setDialog(null);
          }}
        />
      )}
      {note && (
        <div
          className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-full border border-line bg-surface px-4 py-2 text-sm shadow-xl"
          role="status"
        >
          {note}
        </div>
      )}
    </div>
  );
}

function ReplaceDialog({
  defs,
  onClose,
  onApply,
}: {
  defs: Map<string, Card>;
  onClose(): void;
  onApply(list: DeckList, name?: string): void;
}) {
  const [text, setText] = useState('');
  const parsed = useMemo(() => parseDeck(text, defs), [text, defs]);
  const n = totalCards(parsed.list);
  return (
    <Modal title="Replace this deck from a list" onClose={onClose} wide>
      <p className="text-sm text-mute">This replaces every card in the deck with the list you paste.</p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={10}
        aria-label="Deck list"
        className="w-full rounded-lg border border-line bg-bg/70 p-3 font-mono text-sm outline-none focus:border-accent"
        placeholder={'4 BP01-C01\n3 BP01-C02'}
      />
      <p className="text-sm text-mute" aria-live="polite">
        {n} card{n === 1 ? '' : 's'} found
        {parsed.unknown.length ? `, ${parsed.unknown.length} not recognised` : ''}.
      </p>
      <div className="flex justify-end gap-2">
        <button className={btnGhost} onClick={onClose}>
          Cancel
        </button>
        <button className={btnPrimary} disabled={n === 0} onClick={() => onApply(parsed.list, parsed.name)}>
          Replace deck
        </button>
      </div>
    </Modal>
  );
}

export function DeckEditorPage() {
  const { id } = useParams();
  const { user, loaded } = useAuth();
  const [deck, setDeck] = useState<DeckSummary | 'missing' | null>(null);
  const [cards, setCards] = useState<Card[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!user) return;
    setDeck(null);
    Promise.all([listDecks(), loadCards()]).then(
      ([ds, cs]) => {
        setCards(cs);
        setDeck(ds.find((d) => d.id === id) ?? 'missing');
      },
      () => setError(true),
    );
  }, [user, id]);

  if (!loaded) return null;
  if (!user) return <Navigate to="/login" state={{ from: `/decks/${id}` }} replace />;
  if (error) return <p className="p-8 text-center text-mute">Could not load the deck.</p>;
  if (deck === 'missing')
    return (
      <p className="p-10 text-center text-mute">
        That deck does not exist.{' '}
        <Link className="text-accent2 underline" to="/decks">
          Back to my decks
        </Link>
      </p>
    );
  if (!deck || !cards) return <GridSkeleton />;
  return <Editor key={deck.id} deck={deck} cards={cards} />;
}
