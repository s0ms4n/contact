import { useState } from 'react';
import { defaultRulings, type GameView } from '@contact/engine';
import type { Card } from '../../lib/cards';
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
  card?: string;
  onClose(): void;
}) {
  // Printings of the same token (four "Treat" cards, say) are interchangeable, so each name is listed once.
  const byName = new Map<string, Card>();
  for (const d of [...defs.values()].sort((a, b) =>
    a.number.localeCompare(b.number, 'en', { numeric: true }),
  ))
    if (d.type === 'token' && !byName.has(d.name)) byName.set(d.name, d);
  const tokens = [...byName.values()];
  const haveCharacter = view.players[view.viewer].adventure.some(Boolean);
  const choose = (t: Card) => {
    if (card) void act({ type: 'create_token', number: t.number, to: card });
    else useTableUi.getState().setMode({ kind: 'token', number: t.number, name: t.name });
    onClose();
  };
  return (
    <Modal
      title={card ? `Add a token to ${defOf(defs, view, card)?.name ?? 'card'}` : 'Add a token'}
      onClose={onClose}
    >
      {!card && (
        <p className="mb-3 text-sm text-mute">
          {haveCharacter
            ? 'Pick a token, then click one of your characters in play to put it on.'
            : 'Tokens ride on one of your characters, so put a character into play first.'}
        </p>
      )}
      {tokens.length ? (
        <ul className="grid grid-cols-3 gap-3">
          {tokens.map((t) => (
            <li key={t.number}>
              <button
                className="block w-full text-left transition-transform hover:-translate-y-0.5 disabled:opacity-50"
                aria-label={`Add ${t.name}`}
                disabled={!card && !haveCharacter}
                onClick={() => choose(t)}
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
  ['Hold C', 'Hover a card to add or remove counters: click adds, Shift-click or right-click removes'],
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
      <p className="mt-3 text-sm">
        <a
          href="https://ponyrec.net/rules"
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent2 hover:underline"
        >
          Read the rules on PonyRec ↗
        </a>
      </p>
    </Modal>
  );
}

/**
 * Over the hand limit when passing the turn: choose which cards to discard to Retirement, then the turn passes.
 * The turn only moves on once exactly enough are chosen.
 */
function DiscardDialog({
  view,
  defs,
  excess,
  onClose,
}: {
  view: GameView;
  defs: Defs;
  excess: number;
  onClose(): void;
}) {
  const hand = view.players[view.viewer].hand;
  const [chosen, setChosen] = useState<string[]>([]);
  const toggle = (id: string) =>
    setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length < excess ? [...c, id] : c));
  const go = async () => {
    for (const id of chosen) await act({ type: 'move', card: id, to: { zone: 'retirement' } });
    onClose();
    await act({ type: 'next_phase' });
  };
  return (
    <Modal title="Discard down to your hand limit" onClose={onClose} wide>
      <p className="mb-3 text-sm text-mute" data-testid="discard-text">
        You have {hand.length} cards and the limit is {defaultRulings.handLimit}. Choose {excess} to discard to
        Retirement ({chosen.length} of {excess} chosen).
      </p>
      <ul className="flex flex-wrap justify-center gap-3">
        {hand.map((id) => {
          const on = chosen.includes(id);
          const d = defOf(defs, view, id);
          return (
            <li key={id}>
              <button
                aria-pressed={on}
                aria-label={`${on ? 'Keep' : 'Discard'} ${d?.name ?? 'card'}`}
                onClick={() => toggle(id)}
                className={`relative block w-24 rounded-lg transition-transform sm:w-28 ${on ? 'ring-4 ring-pink -translate-y-1' : 'hover:-translate-y-0.5'}`}
              >
                {d && <CardArt card={d} />}
                {on && (
                  <span className="absolute inset-0 grid place-items-center rounded-lg bg-pink/35 text-3xl font-bold">
                    ✕
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex justify-end gap-2">
        <button className={btnGhost} onClick={onClose}>
          Cancel
        </button>
        <button className={btnPrimary} disabled={chosen.length !== excess} onClick={() => void go()}>
          Discard {excess} and pass the turn
        </button>
      </div>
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
  if (d.kind === 'discard')
    return <DiscardDialog view={view} defs={defs} excess={d.excess} onClose={close} />;
  if (d.kind === 'browse') return <BrowseDialog view={view} defs={defs} seat={d.seat} onClose={close} />;
  return <HelpDialog onClose={close} />;
}
