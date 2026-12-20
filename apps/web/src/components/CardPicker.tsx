import { useEffect, useMemo, useState } from 'react';
import { Modal } from './ui';
import { CardArt } from './CardArt';
import { loadCards, type Card } from '../lib/cards';
import { useCollection } from '../lib/collectionStore';
import { ownedCount } from '../lib/collection';

const SHOWN = 60;

/** Pick any card from the art library (yours first) to use as the source of a picture. */
export function CardPicker({ onPick, onCancel }: { onPick(card: Card): void; onCancel(): void }) {
  const [cards, setCards] = useState<Card[] | null>(null);
  const [q, setQ] = useState('');
  const mine = useCollection((s) => s.mine);
  const loadedCollection = useCollection((s) => s.loaded);
  const [ownedOnly, setOwnedOnly] = useState(true);
  const [more, setMore] = useState(1);

  useEffect(() => {
    void loadCards().then(setCards);
    if (!loadedCollection)
      void useCollection
        .getState()
        .load()
        .catch(() => {});
  }, [loadedCollection]);

  const haveAny = mine.size > 0;
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (cards ?? [])
      .filter((c) => !c.variant || ownedCount(mine.get(c.number)) > 0)
      .filter((c) => (ownedOnly && haveAny ? ownedCount(mine.get(c.number)) > 0 : true))
      .filter(
        (c) => !needle || c.name.toLowerCase().includes(needle) || c.number.toLowerCase().includes(needle),
      );
  }, [cards, q, ownedOnly, haveAny, mine]);

  return (
    <Modal title="Choose a card" onClose={onCancel} wide>
      <div className="flex flex-wrap items-center gap-3">
        <input
          autoFocus
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setMore(1);
          }}
          placeholder="Search by name or number, e.g. Twilight Sparkle"
          aria-label="Search cards"
          className="min-w-0 flex-1 rounded-lg border border-line bg-bg px-3 py-2 text-sm"
        />
        {haveAny && (
          <label className="flex items-center gap-2 text-sm text-mute">
            <input
              type="checkbox"
              checked={ownedOnly}
              onChange={(e) => setOwnedOnly(e.target.checked)}
              className="accent-[var(--color-accent)]"
            />
            Only cards I own
          </label>
        )}
      </div>
      <div className="mt-3 max-h-[60vh] overflow-y-auto pr-1">
        {!cards ? (
          <p className="py-8 text-center text-sm text-mute">Loading cards…</p>
        ) : list.length === 0 ? (
          <p className="py-8 text-center text-sm text-mute">
            No cards match.{ownedOnly && haveAny ? ' Untick “Only cards I own” to search them all.' : ''}
          </p>
        ) : (
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5" data-testid="card-picker-list">
            {list.slice(0, SHOWN * more).map((c) => (
              <li key={c.number}>
                <button
                  className="block w-full rounded-lg text-left transition-transform hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                  aria-label={`${c.name} (${c.number})`}
                  onClick={() => onPick(c)}
                >
                  <CardArt card={c} />
                  <span className="mt-1 block truncate text-xs text-mute">{c.name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {list.length > SHOWN * more && (
          <div className="py-3 text-center">
            <button className="text-sm text-accent2 hover:underline" onClick={() => setMore((m) => m + 1)}>
              Show more ({list.length - SHOWN * more} left)
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
