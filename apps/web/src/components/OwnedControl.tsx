import { MAX_COPIES, type Owned } from '../lib/collection';

const btn = 'grid h-7 w-7 place-items-center rounded-md bg-raised text-ink hover:bg-line disabled:opacity-30';

function Stepper({
  label,
  value,
  onChange,
  tone,
}: {
  label: string;
  value: number;
  onChange(n: number): void;
  tone: string;
}) {
  return (
    <div className="flex items-center gap-1" role="group" aria-label={label}>
      <span className={`w-4 text-center text-xs ${tone}`} aria-hidden>
        {label === 'Foil' ? '✦' : '#'}
      </span>
      <button
        className={btn}
        disabled={value <= 0}
        onClick={() => onChange(value - 1)}
        aria-label={`Remove one ${label.toLowerCase()} copy`}
      >
        −
      </button>
      <span className="w-7 text-center text-sm tabular-nums" aria-live="polite">
        {value}
      </span>
      <button
        className={btn}
        disabled={value >= MAX_COPIES}
        onClick={() => onChange(value + 1)}
        aria-label={`Add one ${label.toLowerCase()} copy`}
      >
        +
      </button>
    </div>
  );
}

/** Editor for how many normal and foil copies of a card you own. */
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
  return (
    <div
      className={`flex ${compact ? 'flex-row justify-between gap-2' : 'flex-col gap-2'}`}
      onClick={(e) => e.stopPropagation()}
    >
      <Stepper label="Copies" value={o.qty} tone="text-mute" onChange={(qty) => onChange({ ...o, qty })} />
      {!compact && (
        <Stepper
          label="Foil"
          value={o.foilQty}
          tone="text-pink"
          onChange={(foilQty) => onChange({ ...o, foilQty })}
        />
      )}
    </div>
  );
}
