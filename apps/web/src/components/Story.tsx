import type { DeckList } from '@contact/engine';
import { useState } from 'react';
import type { Card } from '../lib/cards';
import { ROMAN, ZONE_LABEL, ZONE_LIMIT, storyProgress, type StoryLine } from '../lib/deck';
import { CardArt } from './CardArt';
import { Modal, btnGhost, btnPrimary } from './ui';

/** The Story deck: four stage slots, and a picker that fills them all from one Story line. */
export function StorySection({
  list,
  defs,
  lines,
  onChoose,
  onRemove,
  onOpen,
}: {
  list: DeckList;
  defs: Map<string, Card>;
  lines: StoryLine[];
  onChoose(line: StoryLine): void;
  onRemove(n: string): void;
  onOpen(c: Card): void;
}) {
  const prog = storyProgress(list, defs);
  const [picking, setPicking] = useState(false);
  const full = list.story.length === ZONE_LIMIT.story;
  return (
    <section aria-label="Story Deck">
      <h3 className="mb-1 flex items-baseline justify-between text-xs font-semibold uppercase tracking-wide text-mute">
        {ZONE_LABEL.story}
        <span className={full ? 'text-accent2' : ''}>
          {list.story.length}/{ZONE_LIMIT.story}
        </span>
      </h3>
      <div className="mb-2 h-1 overflow-hidden rounded-full bg-raised">
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${full ? 'bg-accent2' : 'bg-accent'}`}
          style={{ width: `${(list.story.length / ZONE_LIMIT.story) * 100}%` }}
        />
      </div>
      <p className="mb-2 truncate text-sm" title={prog.title ?? undefined}>
        {prog.title ? <strong>{prog.title}</strong> : <span className="text-mute">No Story chosen yet.</span>}
      </p>
      <ol className="grid grid-cols-4 gap-2">
        {prog.slots.map((c, i) => (
          <li key={i} className="relative">
            {c ? (
              <>
                <button
                  className="block w-full"
                  onClick={() => onOpen(c)}
                  aria-label={`Stage ${ROMAN[i + 1]}: ${c.name}`}
                >
                  <CardArt card={c} />
                </button>
                <button
                  className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-bg text-xs text-mute shadow ring-1 ring-line hover:text-pink"
                  onClick={() => onRemove(c.number)}
                  aria-label={`Remove ${c.name}`}
                >
                  ✕
                </button>
              </>
            ) : (
              <div className="grid aspect-[63/88] place-items-center rounded-[5%/3.6%] border border-dashed border-line text-xs text-mute">
                {ROMAN[i + 1]}
              </div>
            )}
            <div className="mt-0.5 text-center text-[10px] uppercase tracking-wide text-mute">
              Stage {ROMAN[i + 1]}
            </div>
          </li>
        ))}
      </ol>
      <button className={`${btnGhost} mt-2 w-full`} onClick={() => setPicking(true)}>
        {prog.title ? 'Change story…' : 'Choose a story…'}
      </button>
      {picking && (
        <StoryPicker
          lines={lines}
          current={prog.title}
          onClose={() => setPicking(false)}
          onPick={(l) => {
            onChoose(l);
            setPicking(false);
          }}
        />
      )}
    </section>
  );
}

function StoryPicker({
  lines,
  current,
  onClose,
  onPick,
}: {
  lines: StoryLine[];
  current: string | null;
  onClose(): void;
  onPick(l: StoryLine): void;
}) {
  const [q, setQ] = useState('');
  const shown = lines.filter((l) => l.title.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Modal title="Choose a Story" onClose={onClose} wide>
      <p className="text-sm text-mute">
        A Story is four cards, one for each stage. Picking one fills all four slots.
      </p>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search stories…"
        aria-label="Search stories"
        type="search"
        autoFocus
        className="w-full rounded-lg border border-line bg-bg/70 px-3 py-2 outline-none focus:border-accent"
      />
      <ul className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
        {shown.map((l) => (
          <li
            key={l.title}
            className={`flex items-center gap-3 rounded-xl border p-2 ${l.title === current ? 'border-accent2 bg-accent2/5' : 'border-line'}`}
          >
            <div className="flex shrink-0 gap-1.5">
              {l.stages.map((c) => (
                <div key={c.number} className="w-11" title={`Stage ${ROMAN[c.stage ?? 0]}: ${c.name}`}>
                  <CardArt card={c} />
                </div>
              ))}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{l.title}</div>
              <div className="text-xs text-mute">{l.stages[0].set}</div>
            </div>
            <button
              className={btnPrimary}
              onClick={() => onPick(l)}
              aria-label={l.title === current ? `${l.title} (chosen)` : `Use ${l.title}`}
            >
              {l.title === current ? 'Chosen' : 'Use'}
            </button>
          </li>
        ))}
        {shown.length === 0 && (
          <li className="py-6 text-center text-sm text-mute">No Story matches “{q}”.</li>
        )}
      </ul>
    </Modal>
  );
}
