import { MAX_COPIES, type Owned } from '../lib/collection';

const btn =
  'grid h-7 w-7 place-items-center rounded-md bg-raised text-ink hover:bg-line disabled:cursor-not-allowed disabled:opacity-30';

function Stepper({ label, value, onChange }: { label: string; value: number; onChange(n: number): void }) {
  const noun = label === 'Foil' ? 'foil copy' : 'copy';
  return (
    <div className="flex items-center justify-between gap-1" role="group" aria-label={label}>
      <button
        className={btn}
        disabled={value <= 0}
        onClick={() => onChange(value - 1)}
        aria-label={`Remove one ${noun}`}
      >
        −
      </button>
      <span className="min-w-6 text-center text-sm font-medium tabular-nums" aria-live="polite">
        {value}
      </span>
      <button
        className={btn}
        disabled={value >= MAX_COPIES}
        onClick={() => onChange(value + 1)}
        aria-label={`Add one ${noun}`}
      >
        +
      </button>
    </div>
  );
}

/** Editor for how many normal and foil copies of a card you own. `compact` shows only the normal count, for tiles. */
export function OwnedControl({
  owned,
  onChange,
  compact = false,
}: {
  owned: Owned | undefined;
  onChange(next: Owned): void;
  compact?: boolean;
}) {
  const o = owned ?? { qty: 0, foilQty: 0 };
  if (compact) {
    return (
      <div onClick={(e) => e.stopPropagation()}>
        <Stepper label="Copies" value={o.qty} onChange={(qty) => onChange({ ...o, qty })} />
      </div>
    );
  }
  return (
    <div
      className="grid max-w-64 grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2"
      onClick={(e) => e.stopPropagation()}
    >
      <span className="text-sm text-mute">Copies</span>
      <Stepper label="Copies" value={o.qty} onChange={(qty) => onChange({ ...o, qty })} />
      <span className="text-sm text-pink">Foil copies</span>
      <Stepper label="Foil" value={o.foilQty} onChange={(foilQty) => onChange({ ...o, foilQty })} />
    </div>
  );
}
