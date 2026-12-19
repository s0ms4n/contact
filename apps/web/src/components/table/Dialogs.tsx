import { useState } from 'react';
import type { GameView } from '@contact/engine';
import { act, useTableUi } from '../../lib/tableUi';
import { defOf, type Defs } from '../../lib/tableModel';
import { CardArt } from '../CardArt';
import { Modal, btnGhost, btnPrimary } from '../ui';
import { GameCard } from './GameCard';

const field =
  'w-full rounded-lg border border-line bg-bg/70 px-3 py-2 text-sm outline-none focus:border-accent';

function ModDialog({
  view,
  defs,
  card,
  onClose,
}: {
  view: GameView;
  defs: Defs;
  card: string;
  onClose(): void;
}) {
  const [insp, setInsp] = useState('0');
  const [cost, setCost] = useState('0');
  const [until, setUntil] = useState<'turn' | 'contact' | 'permanent'>('turn');
  const [label, setLabel] = useState('');
  const int = (v: string) => Math.max(-20, Math.min(20, Math.trunc(Number(v) || 0)));
  const none = !int(insp) && !int(cost);
  return (
    <Modal title={`Modifier on ${defOf(defs, view, card)?.name ?? 'card'}`} onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (none) return;
          void act({
            type: 'add_mod',
            card,
            inspiration: int(insp) || undefined,
            cost: int(cost) || undefined,
            until,
            label: label.trim().slice(0, 40) || undefined,
          });
          onClose();
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm">
            Inspiration
            <input
              className={field}
              type="number"
              value={insp}
              onChange={(e) => setInsp(e.target.value)}
              aria-label="Inspiration change"
            />
          </label>
          <label className="text-sm">
            Cost
            <input
              className={field}
              type="number"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
              aria-label="Cost change"
            />
          </label>
        </div>
        <label className="block text-sm">
          Lasts until
          <select
            className={field}
            value={until}
            onChange={(e) => setUntil(e.target.value as typeof until)}
            aria-label="Lasts until"
          >
            <option value="turn">the end of the turn</option>
            <option value="contact">the end of Contact</option>
            <option value="permanent">it is removed</option>
          </select>
        </label>
        <label className="block text-sm">
          Note (optional)
          <input
            className={field}
            value={label}
            maxLength={40}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g. Rainbow Power"
            aria-label="Note"
          />
        </label>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={btnGhost} onClick={onClose}>
            Cancel
          </button>
          <button className={btnPrimary} disabled={none}>
            Add
          </button>
        </div>
      </form>
    </Modal>
  );
}

function TokenDialog({
  view,
  defs,
  card,
  onClose,
}: {
  view: GameView;
  defs: Defs;
  card: string;
  onClose(): void;
}) {
  const tokens = [...defs.values()].filter((d) => d.type === 'token');
  return (
    <Modal title={`Add a token to ${defOf(defs, view, card)?.name ?? 'card'}`} onClose={onClose}>
      {tokens.length ? (
        <ul className="grid grid-cols-3 gap-3">
          {tokens.map((t) => (
            <li key={t.number}>
              <button
                className="block w-full text-left transition-transform hover:-translate-y-0.5"
                aria-label={`Add ${t.name}`}
                onClick={() => {
                  void act({ type: 'create_token', number: t.number, to: card });
                  onClose();
                }}
              >
                <CardArt card={t} />
                <span className="mt-1 block truncate text-xs text-mute">{t.name}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-mute">There are no token cards in the card data.</p>
      )}
    </Modal>
  );
}

function BrowseDialog({
  view,
  defs,
  seat,
  onClose,
}: {
  view: GameView;
  defs: Defs;
  seat: 0 | 1;
  onClose(): void;
}) {
  const P = view.players[seat];
  const mine = seat === view.viewer;
  const cards = [...P.retirement].reverse(); // most recent first
  return (
    <Modal title={`${mine ? 'Your' : "Opponent's"} Retirement (${cards.length})`} onClose={onClose} wide>
      {cards.length ? (
        <div className="grid grid-cols-4 gap-3 sm:grid-cols-6" data-testid="retirement-list">
          {cards.map((id) => (
            <GameCard key={id} view={view} defs={defs} id={id} noTap className="!w-full" />
          ))}
        </div>
      ) : (
        <p className="py-6 text-center text-sm text-mute">Nothing has been retired yet.</p>
      )}
      <p className="mt-3 text-xs text-mute">
        {mine ? 'Click a card for its options.' : 'You can look, but only they can move their cards.'}
      </p>
    </Modal>
  );
}

const KEYS: [string, string][] = [
  ['D', 'Draw a card'],
  ['T', 'Tap or untap the card under the pointer'],
  ['P', 'Ping the card under the pointer'],
  ['Alt + click', 'Ping a card'],
  ['Esc', 'Cancel an arrow, target or menu'],
  ['Click a card', 'Open its menu (play, tap, move, modify…)'],
  ['Drag your card', 'Drop it on a slot, Retirement or your hand'],
];

function HelpDialog({ onClose }: { onClose(): void }) {
  return (
    <Modal title="How the table works" onClose={onClose}>
      <ul className="divide-y divide-line text-sm">
        {KEYS.map(([k, v]) => (
          <li key={k} className="flex gap-3 py-2">
            <kbd className="w-28 shrink-0 rounded bg-raised px-2 py-0.5 text-center text-xs">{k}</kbd>
            <span className="text-mute">{v}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-mute">
        The table does not enforce effects: you play them by hand and show them with pings, arrows, tapping,
        counters and the resolution zone. Only mechanical steps (drawing, untapping, adding a Scene, Contact
        totals) happen for you. You can never move your opponent’s cards: point at one and they retire it
        themselves.
      </p>
    </Modal>
  );
}

/** Whichever window the player has opened over the table. */
export function Dialogs({ view, defs }: { view: GameView; defs: Defs }) {
  const d = useTableUi((s) => s.dialog);
  const close = () => useTableUi.getState().openDialog(null);
  if (!d) return null;
  if (d.kind === 'mod') return <ModDialog view={view} defs={defs} card={d.card} onClose={close} />;
  if (d.kind === 'token') return <TokenDialog view={view} defs={defs} card={d.card} onClose={close} />;
  if (d.kind === 'browse') return <BrowseDialog view={view} defs={defs} seat={d.seat} onClose={close} />;
  return <HelpDialog onClose={close} />;
}
