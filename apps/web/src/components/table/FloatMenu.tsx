import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface MenuItem {
  label: string;
  run?: () => void;
  disabled?: boolean;
  /** Short reason shown under a disabled item, or a hint under an enabled one. */
  hint?: string;
  danger?: boolean;
  /** A heading row (not clickable). */
  heading?: boolean;
}

/** A menu that opens beside an element (by its bounding box) and stays on screen. */
export function FloatMenu({
  anchor,
  items,
  onClose,
  title,
}: {
  anchor: DOMRect;
  items: MenuItem[];
  onClose(): void;
  title?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const gap = 8;
    let left = anchor.right + gap;
    if (left + width > innerWidth - 8) left = Math.max(8, anchor.left - width - gap);
    const top = Math.min(Math.max(8, anchor.top), Math.max(8, innerHeight - height - 8));
    setPos({ left, top });
  }, [anchor, items.length]);

  useEffect(() => {
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    // the click that opened the menu has already happened; listen from the next tick
    const t = setTimeout(() => document.addEventListener('mousedown', away), 0);
    document.addEventListener('keydown', key);
    window.addEventListener('resize', onClose);
    return () => {
      clearTimeout(t);
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', key);
      window.removeEventListener('resize', onClose);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      role="menu"
      aria-label={title}
      className="menu-in fixed z-[60] min-w-[190px] max-w-[260px] rounded-xl border border-line bg-surface/95 p-1 shadow-2xl backdrop-blur"
      style={{ left: pos?.left ?? -999, top: pos?.top ?? -999, visibility: pos ? 'visible' : 'hidden' }}
    >
      {title && (
        <div className="truncate px-3 pb-1 pt-1.5 text-xs font-semibold uppercase tracking-wide text-mute">
          {title}
        </div>
      )}
      {items.map((it, i) =>
        it.heading ? (
          <div key={i} className="px-3 pb-0.5 pt-2 text-[11px] uppercase tracking-wide text-mute">
            {it.label}
          </div>
        ) : (
          <button
            key={i}
            role="menuitem"
            disabled={it.disabled}
            title={it.hint}
            onClick={() => {
              onClose();
              it.run?.();
            }}
            className={`flex w-full flex-col rounded-lg px-3 py-1.5 text-left text-sm transition-colors enabled:hover:bg-raised disabled:cursor-not-allowed disabled:opacity-40 ${it.danger ? 'text-pink' : ''}`}
          >
            {it.label}
            {it.hint && it.disabled && <span className="text-xs text-mute">{it.hint}</span>}
          </button>
        ),
      )}
    </div>
  );
}
