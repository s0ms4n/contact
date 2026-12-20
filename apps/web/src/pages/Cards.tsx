import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CardArt } from '../components/CardArt';
import { CardDetail } from '../components/CardDetail';
import { HoloCard } from '../components/HoloCard';
import { OwnedControl } from '../components/OwnedControl';
import { GridSkeleton, Icon } from '../components/ui';
import type { CardType } from '@contact/engine';
import { ownedCount, type Owned, type OwnedMap } from '../lib/collection';
import { useSettings } from '../lib/store';
import {
  SET_LABEL,
  TYPE_LABEL,
  TYPE_ORDER,
  baseRarity,
  defaultFilters,
  facets,
  filterCards,
  foilTier,
  isLandscape,
  loadCards,
  type Card,
  type Filters,
  type SortKey,
} from '../lib/cards';

const SORTS: [SortKey, string][] = [
  ['number', 'Number'],
  ['name', 'Name'],
  ['cost', 'Cost'],
  ['inspiration', 'Inspiration'],
  ['type', 'Type'],
  ['set', 'Set'],
  ['rarity', 'Rarity'],
];
const PAGE = 90;
const snapshotOwned = (owned?: OwnedMap) =>
  owned ? new Set([...owned].filter(([, o]) => ownedCount(o) > 0).map(([n]) => n)) : undefined;

const chip = (on: boolean) =>
  `rounded-full border px-3 py-1 text-sm transition-colors ${on ? 'border-accent bg-accent/20 text-ink' : 'border-line text-mute hover:border-mute hover:text-ink'}`;

function Toggle<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: [T, string][];
  value: T[];
  onChange(v: T[]): void;
  label: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={label}>
      {items.map(([k, text]) => (
        <button
          key={k}
          className={chip(value.includes(k))}
          aria-pressed={value.includes(k)}
          onClick={() => onChange(value.includes(k) ? value.filter((x) => x !== k) : [...value, k])}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export function CardsPage() {
  const [cards, setCards] = useState<Card[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    loadCards().then(setCards, () => setError(true));
  }, []);
  if (error)
    return <p className="p-8 text-center text-mute">Could not load the cards. Is the server running?</p>;
  if (!cards) return <GridSkeleton />;
  return <CardBrowser cards={cards} />;
}

/**
 * The searchable, sortable card list. With `owned` it also shows what you have (dimming what you are missing)
 * and can filter by it; with `onSet` the counts are editable.
 */
export function CardBrowser({
  cards,
  owned,
  onSet,
  extra,
  tileAction,
  zones,
  detailExtra,
  ownedFirst,
}: {
  cards: Card[];
  owned?: OwnedMap;
  onSet?: (number: string, next: Owned) => void;
  extra?: ReactNode;
  /** Replaces the owned stepper under each tile (and adds a column in the table): e.g. "add to deck". */
  tileAction?: (card: Card) => ReactNode;
  /** Quick type presets shown under the toolbar, e.g. the deck zones. */
  zones?: { label: string; types: CardType[] }[];
  /** Extra content in the card detail view. */
  detailExtra?: (card: Card) => ReactNode;
  /** Offer the "Owned first" sort and start with it (collections). */
  ownedFirst?: boolean;
}) {
  const [f, setF] = useState<Filters>(() => ({ ...defaultFilters, sort: ownedFirst ? 'owned' : 'number' }));
  // The Owned sort uses a snapshot, so a card you just added keeps its place instead of jumping under the cursor.
  const [firstSet, setFirstSet] = useState<Set<string> | undefined>(() => snapshotOwned(owned));
  useEffect(() => {
    if (f.sort === 'owned') setFirstSet(snapshotOwned(owned));
    // only when the sort is (re)chosen; a different collection mounts a fresh browser
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.sort]);
  const cardSize = useSettings((x) => x.cardSize);
  const [view, setView] = useState<'grid' | 'table'>(
    () => (localStorage.getItem('contact.cardview') as 'grid' | 'table') ?? 'grid',
  );
  const [open, setOpen] = useState<number | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [panel, setPanel] = useState(() => localStorage.getItem('contact.filterpanel') === '1');
  useEffect(() => localStorage.setItem('contact.filterpanel', panel ? '1' : '0'), [panel]);
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => localStorage.setItem('contact.cardview', view), [view]);

  const q = useDeferredValue(f); // typing stays responsive while a long list re-filters
  const list = useMemo(() => filterCards(cards, q, owned, firstSet), [cards, q, owned, firstSet]);
  const fx = useMemo(() => facets(cards), [cards]);
  useEffect(() => setShown(PAGE), [q]);

  // reveal more cards as the sentinel scrolls into view
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => e[0]?.isIntersecting && setShown((n) => n + PAGE), {
      rootMargin: '600px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, [list.length, view]);

  const set = (p: Partial<Filters>) => setF((x) => ({ ...x, ...p }));
  const step = useCallback(
    (d: number) => setOpen((i) => (i === null ? i : Math.min(list.length - 1, Math.max(0, i + d)))),
    [list.length],
  );
  const close = useCallback(() => setOpen(null), []);
  const active =
    f.q ||
    f.types.length ||
    f.sets.length ||
    f.rarities.length ||
    f.minCost !== null ||
    f.maxCost !== null ||
    f.unreleased ||
    f.variants ||
    f.owned !== 'all';
  const activeCount =
    (f.types.length ? 1 : 0) +
    (f.sets.length ? 1 : 0) +
    (f.rarities.length ? 1 : 0) +
    (f.minCost !== null || f.maxCost !== null ? 1 : 0) +
    (f.variants ? 1 : 0) +
    (f.unreleased ? 1 : 0) +
    (f.owned !== 'all' ? 1 : 0);

  if (cards.length === 0)
    return (
      <p className="p-8 text-center text-mute">
        This server has no card data yet. An admin can import it, or place JSON files in{' '}
        <code>data/cards</code>.
      </p>
    );

  const visible = list.slice(0, shown);
  return (
    <div className="mx-auto max-w-[1500px] px-4 pb-16 pt-4">
      {extra}
      <div className="sticky top-14 z-20 -mx-4 border-b border-line bg-bg/85 px-4 py-3 backdrop-blur">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={f.q}
            onChange={(e) => set({ q: e.target.value })}
            placeholder="Search name, text, keyword or number…"
            aria-label="Search cards"
            type="search"
            className="min-w-[12rem] flex-[3_1_16rem] rounded-lg border border-line bg-surface px-3 py-2 outline-none placeholder:text-mute focus:border-accent"
          />
          {owned && (
            <select
              value={f.owned}
              onChange={(e) => set({ owned: e.target.value as Filters['owned'] })}
              aria-label="Ownership"
              className="rounded-lg border border-line bg-surface px-3 py-2"
            >
              <option value="all">All cards</option>
              <option value="owned">Owned</option>
              <option value="missing">Missing</option>
            </select>
          )}
          <select
            value={f.sort}
            onChange={(e) => {
              const sort = e.target.value as SortKey;
              set({ sort, dir: sort === 'rarity' ? 'desc' : f.dir }); // rarest first is what people look for
            }}
            aria-label="Sort by"
            className="rounded-lg border border-line bg-surface px-3 py-2"
          >
            {(ownedFirst ? [['owned', 'Owned first'] as [SortKey, string], ...SORTS] : SORTS).map(
              ([k, t]) => (
                <option key={k} value={k}>
                  {k === 'owned' ? t : `Sort: ${t}`}
                </option>
              ),
            )}
          </select>
          <button
            className={chip(false)}
            onClick={() => set({ dir: f.dir === 'asc' ? 'desc' : 'asc' })}
            aria-label="Toggle sort direction"
          >
            {f.dir === 'asc' ? '↑ Asc' : '↓ Desc'}
          </button>
          <div className="flex overflow-hidden rounded-lg border border-line" role="group" aria-label="View">
            {(['grid', 'table'] as const).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                aria-pressed={view === v}
                className={`px-3 py-2 text-sm ${view === v ? 'bg-accent/25 text-ink' : 'text-mute hover:text-ink'}`}
              >
                {v === 'grid' ? 'Grid' : 'Table'}
              </button>
            ))}
          </div>
          <button
            onClick={() => setPanel((o) => !o)}
            aria-expanded={panel}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm ${panel || activeCount ? 'border-accent text-ink' : 'border-line text-mute hover:text-ink'}`}
          >
            {Icon.filter}
            Filters
            {activeCount > 0 && (
              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-xs font-bold text-white">
                {activeCount}
              </span>
            )}
          </button>
          {active && (
            <button
              className="text-sm text-accent2 hover:underline"
              onClick={() => setF({ ...defaultFilters, sort: f.sort, dir: f.dir })}
            >
              Clear filters
            </button>
          )}
          <span className="ml-auto text-sm text-mute" aria-live="polite">
            {list.length.toLocaleString()} card{list.length === 1 ? '' : 's'}
          </span>
        </div>
        {zones && (
          <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Card zone">
            {[{ label: 'All', types: [] as CardType[] }, ...zones].map((z) => {
              const on = z.types.length === f.types.length && z.types.every((t) => f.types.includes(t));
              return (
                <button
                  key={z.label}
                  className={chip(on)}
                  aria-pressed={on}
                  onClick={() => set({ types: z.types })}
                >
                  {z.label}
                </button>
              );
            })}
          </div>
        )}
        {panel && (
          <div className="mt-3 max-h-[50vh] space-y-3 overflow-y-auto pb-1 pr-1">
            <Toggle
              label="Type"
              items={TYPE_ORDER.filter((t) => cards.some((c) => c.type === t)).map((t) => [t, TYPE_LABEL[t]])}
              value={f.types}
              onChange={(types) => set({ types })}
            />
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <Toggle
                label="Set"
                items={fx.sets.map((s) => [s, s])}
                value={f.sets}
                onChange={(sets) => set({ sets })}
              />
              <Toggle
                label="Rarity"
                items={fx.rarities.map((r) => [r, r])}
                value={f.rarities}
                onChange={(rarities) => set({ rarities })}
              />
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <label className="flex items-center gap-2 text-sm text-mute">
                Cost
                {(['minCost', 'maxCost'] as const).map((k, i) => (
                  <span key={k} className="flex items-center gap-2">
                    {i === 1 && '–'}
                    <input
                      type="number"
                      min={0}
                      max={fx.maxCost}
                      value={f[k] ?? ''}
                      placeholder={i ? 'max' : 'min'}
                      aria-label={k === 'minCost' ? 'Minimum cost' : 'Maximum cost'}
                      onChange={(e) => set({ [k]: e.target.value === '' ? null : Number(e.target.value) })}
                      className="w-16 rounded-md border border-line bg-surface px-2 py-1 text-ink outline-none focus:border-accent"
                    />
                  </span>
                ))}
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm text-mute">
                <input
                  type="checkbox"
                  checked={f.variants}
                  onChange={(e) => set({ variants: e.target.checked })}
                />{' '}
                Show variants
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm text-mute">
                <input
                  type="checkbox"
                  checked={f.unreleased}
                  onChange={(e) => set({ unreleased: e.target.checked })}
                />{' '}
                Show unreleased
              </label>
            </div>
          </div>
        )}
      </div>

      {list.length === 0 ? (
        <p className="py-20 text-center text-mute">No cards match those filters.</p>
      ) : view === 'grid' ? (
        <div
          className="grid gap-4 pt-5"
          style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${cardSize}px, 1fr))` }}
        >
          {visible.map((c, i) => (
            <div key={c.number} className="group relative">
              <button
                onClick={() => setOpen(i)}
                className="block w-full text-left outline-none"
                aria-label={c.name}
              >
                <div
                  className={
                    owned && ownedCount(owned.get(c.number)) === 0
                      ? 'opacity-45 saturate-50 transition hover:opacity-100 hover:saturate-100'
                      : ''
                  }
                >
                  <HoloCard tier={foilTier(c)} tilt={14} landscape={isLandscape(c)}>
                    <CardArt card={c} />
                  </HoloCard>
                </div>
                <div className="mt-1.5 truncate px-0.5 text-sm font-medium group-focus-visible:text-accent2">
                  {c.name}
                </div>
                <div className="flex items-center justify-between gap-2 px-0.5 text-xs text-mute">
                  <span className="truncate">
                    {c.number}
                    {c.rarity && <span data-testid="tile-rarity"> · {c.rarity}</span>}
                    {c.cost !== undefined && ` · ${c.cost}`}
                    {c.inspiration !== undefined && ` / ${c.inspiration}`}
                  </span>
                  {owned && ownedCount(owned.get(c.number)) > 0 && (
                    <span className="shrink-0 rounded-full bg-accent2/15 px-2 py-0.5 font-bold text-accent2">
                      ×{ownedCount(owned.get(c.number))}
                    </span>
                  )}
                </div>
              </button>
              {tileAction ? (
                <div className="mt-1.5">{tileAction(c)}</div>
              ) : (
                onSet && (
                  <div className="mt-1.5">
                    <OwnedControl compact owned={owned?.get(c.number)} onChange={(o) => onSet(c.number, o)} />
                  </div>
                )
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-5 overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-surface text-xs uppercase tracking-wide text-mute">
              <tr>
                <th className="w-14 p-2" />
                {(
                  [
                    ['number', 'Number'],
                    ['name', 'Name'],
                    ['type', 'Type'],
                    ['cost', 'Cost'],
                    ['inspiration', 'Insp.'],
                    ['rarity', 'Rarity'],
                  ] as [SortKey, string][]
                ).map(([k, t]) => (
                  <th
                    key={k}
                    className="cursor-pointer select-none p-2 hover:text-ink"
                    onClick={() =>
                      set(
                        f.sort === k
                          ? { dir: f.dir === 'asc' ? 'desc' : 'asc' }
                          : { sort: k, dir: k === 'rarity' ? 'desc' : 'asc' },
                      )
                    }
                    aria-sort={f.sort === k ? (f.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                  >
                    {t} {f.sort === k && (f.dir === 'asc' ? '▲' : '▼')}
                  </th>
                ))}
                {owned && <th className="p-2">Owned</th>}
                {tileAction && <th className="p-2">Deck</th>}
                <th className="p-2">Text</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((c, i) => (
                <tr
                  key={c.number}
                  onClick={() => setOpen(i)}
                  className="cursor-pointer border-t border-line/70 hover:bg-raised/70"
                >
                  <td className="p-1.5">
                    <div className={isLandscape(c) ? 'w-14' : 'w-10'}>
                      <CardArt card={c} />
                    </div>
                  </td>
                  <td className="p-2 text-mute">{c.number}</td>
                  <td className="p-2 font-medium">{c.name}</td>
                  <td className="p-2 text-mute">{TYPE_LABEL[c.type]}</td>
                  <td className="p-2">{c.cost ?? '–'}</td>
                  <td className="p-2">{c.inspiration ?? '–'}</td>
                  <td className="p-2 text-mute">{baseRarity(c.rarity) || '–'}</td>
                  {owned && (
                    <td className="p-2">
                      {onSet ? (
                        <OwnedControl
                          compact
                          owned={owned.get(c.number)}
                          onChange={(o) => onSet(c.number, o)}
                        />
                      ) : (
                        ownedCount(owned.get(c.number)) || '–'
                      )}
                    </td>
                  )}
                  {tileAction && (
                    <td className="p-2" onClick={(e) => e.stopPropagation()}>
                      {tileAction(c)}
                    </td>
                  )}
                  <td className="max-w-md truncate p-2 text-mute" title={c.text}>
                    {c.text}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div ref={sentinel} className="h-8" />
      {open !== null && list[open] && (
        <CardDetail
          card={list[open]}
          onClose={close}
          onStep={step}
          owned={owned?.get(list[open].number)}
          onSet={onSet && ((o) => onSet(list[open]!.number, o))}
          extra={detailExtra?.(list[open])}
        />
      )}
    </div>
  );
}
