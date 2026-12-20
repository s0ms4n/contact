import { useMemo } from 'react';
import type { GameView } from '@contact/engine';
import { act, useTableUi } from '../../lib/tableUi';
import { defOf, whereIs, type Defs } from '../../lib/tableModel';
import { FloatMenu, type MenuItem } from './FloatMenu';

const mod = (card: string, inspiration: number) =>
  void act({
    type: 'add_mod',
    card,
    inspiration,
    until: 'turn',
    label: inspiration > 0 ? 'Bonus' : 'Penalty',
  });

/** The menu for the selected card. What is offered depends on whose card it is and where it sits. */
export function CardMenu({ view, defs }: { view: GameView; defs: Defs }) {
  const id = useTableUi((s) => s.selected);
  const anchor = useTableUi((s) => s.anchor);
  const { setMode, select, openDialog } = useTableUi.getState();
  const items = useMemo<MenuItem[]>(() => {
    if (!id || !view.cards[id]) return [];
    const c = view.cards[id]!;
    const d = defOf(defs, view, id);
    const at = whereIs(view, id);
    const mine = c.owner === view.viewer;
    const out: MenuItem[] = [];
    const resolving = view.resolving.filter((r) => r.by === view.viewer);

    if (mine && at) {
      const z = at.zone;
      if ((z === 'hand' || z === 'revealed' || z === 'looking') && d?.type === 'scene') {
        // Scenes only live in the Scene Deck and the Scene Area
        out.push({
          label: 'To the Scene Area',
          run: () => void act({ type: 'move', card: id, to: { zone: 'scenes' } }),
        });
        out.push({
          label: 'To the top of the Scene Deck',
          run: () => void act({ type: 'move', card: id, to: { zone: 'sceneDeck', pos: 'top' } }),
        });
        out.push({
          label: 'To the bottom of the Scene Deck',
          run: () => void act({ type: 'move', card: id, to: { zone: 'sceneDeck', pos: 'bottom' } }),
        });
      } else if ((z === 'hand' || z === 'revealed' || z === 'looking') && d) {
        if (d.type === 'item')
          out.push({ label: 'Play on a character…', run: () => setMode({ kind: 'adorn', card: id }) });
        else if (d.type === 'character' || d.type === 'event')
          out.push({
            label: d.type === 'event' ? 'Play event' : 'Play to the Adventure Area',
            run: () => void act({ type: 'play', card: id }),
          });
        if (d.type !== 'item')
          out.push({
            label: 'Play without paying',
            hint: 'Skips the Harmony check, for effects that let you play for free',
            run: () => void act({ type: 'play', card: id, force: true }),
          });
        out.push({
          label: 'Show in the resolution zone',
          run: () => void act({ type: 'resolve_start', card: id, label: 'Shown' }),
        });
        if (z === 'hand') {
          const shown = view.shown?.includes(id);
          out.push({
            label: shown ? 'Stop showing to your opponent' : 'Show to your opponent',
            run: () =>
              void act(
                shown
                  ? { type: 'reveal_hand', cards: [id], hide: true }
                  : { type: 'reveal_hand', cards: [id] },
              ),
          });
        }
        out.push({ heading: true, label: 'Move' });
        out.push({
          label: 'To Retirement',
          run: () => void act({ type: 'move', card: id, to: { zone: 'retirement' } }),
        });
        out.push({
          label: 'To the top of the deck',
          run: () => void act({ type: 'move', card: id, to: { zone: 'deck', pos: 'top' } }),
        });
        out.push({
          label: 'To the bottom of the deck',
          run: () => void act({ type: 'move', card: id, to: { zone: 'deck', pos: 'bottom' } }),
        });
        if (z !== 'hand')
          out.push({
            label: 'To hand',
            run: () => void act({ type: 'move', card: id, to: { zone: 'hand' } }),
          });
      }
      if (z === 'adventure' || z === 'attached') {
        if (z === 'adventure') {
          out.push({ label: c.tapped ? 'Untap' : 'Tap', run: () => void act({ type: 'tap', card: id }) });
          out.push({
            label: 'Show in the resolution zone',
            run: () => void act({ type: 'resolve_start', card: id, label: 'Ability' }),
          });
          out.push({ heading: true, label: 'Modify' });
          out.push({ label: '+1 Inspiration this turn', run: () => mod(id, 1) });
          out.push({ label: '+2 Inspiration this turn', run: () => mod(id, 2) });
          out.push({ label: '−1 Inspiration this turn', run: () => mod(id, -1) });
          out.push({ label: 'Other modifier…', run: () => openDialog({ kind: 'mod', card: id }) });
          out.push({
            label: 'Add a token (Present, Treat)…',
            run: () => openDialog({ kind: 'token', card: id }),
          });
          out.push({
            label: 'Add a counter',
            run: () => void act({ type: 'marker', card: id, key: 'counter', delta: 1 }),
          });
          if (c.markers.counter)
            out.push({
              label: 'Remove a counter',
              run: () => void act({ type: 'marker', card: id, key: 'counter', delta: -1 }),
            });
          if (c.mods.length)
            out.push({
              label: 'Clear modifiers',
              run: () => c.mods.forEach((m) => void act({ type: 'remove_mod', card: id, mod: m.id })),
            });
        }
        out.push({ heading: true, label: 'Move' });
        if (z === 'attached' && d?.type === 'item')
          out.push({ label: 'Move to another character…', run: () => setMode({ kind: 'attach', card: id }) });
        out.push({
          label: 'Retire',
          run: () => void act({ type: 'move', card: id, to: { zone: 'retirement' } }),
        });
        out.push({
          label: 'Return to hand',
          run: () => void act({ type: 'move', card: id, to: { zone: 'hand' } }),
        });
      }
      if (z === 'scenes') {
        out.push({ label: c.tapped ? 'Untap' : 'Tap', run: () => void act({ type: 'tap', card: id }) });
        out.push({
          label: c.faceDown ? 'Turn face up' : 'Turn face down',
          run: () => void act({ type: 'flip', card: id }),
        });
        out.push({ heading: true, label: 'Ins Boost: flip this Scene to help a character' });
        const printed = d?.inspiration;
        for (const amount of [...new Set([printed ?? 1, 1, 2, 3])].sort((x, y) => x - y))
          out.push({
            label: `Boost +${amount}${amount === printed ? ' (printed)' : ''}…`,
            run: () => setMode({ kind: 'boost', scene: id, amount }),
          });
      }
      if (z === 'retirement') {
        out.push({
          label: 'Return to hand',
          run: () => void act({ type: 'move', card: id, to: { zone: 'hand' } }),
        });
        out.push({
          label: 'Show in the resolution zone',
          run: () => void act({ type: 'resolve_start', card: id, label: 'From Retirement' }),
        });
      }
      if (z === 'story') {
        if (d?.type === 'main_character') {
          const stage = view.players[c.owner].stage;
          if (stage < 4) {
            out.push({
              label: `Promote to Story ${['I', 'II', 'III', 'IV'][stage]}`,
              run: () => void act({ type: 'promote' }),
            });
            out.push({
              label: 'Promote, even past a Plan',
              hint: 'Skips the check for your opponent’s Plan on that stage',
              run: () => void act({ type: 'promote', force: true }),
            });
          }
        }
        out.push({
          label: 'Show in the resolution zone',
          run: () => void act({ type: 'resolve_start', card: id, label: 'Story' }),
        });
      }
    }

    if (resolving.length) {
      out.push({ heading: true, label: 'Resolution' });
      for (const r of resolving) {
        const isTarget = r.targets.includes(id);
        out.push({
          label: `${isTarget ? 'Remove from' : 'Target of'} ${defOf(defs, view, r.card)?.name ?? 'effect'}`,
          run: () => void act({ type: 'resolve_target', entry: r.id, target: id, on: !isTarget }),
        });
      }
    }
    out.push({ heading: true, label: 'Show' });
    out.push({ label: 'Ping this card', run: () => void act({ type: 'ping', card: id }) });
    out.push({ label: 'Draw an arrow from here…', run: () => setMode({ kind: 'arrow', from: id }) });
    if (!mine)
      out.push({
        label: 'Ask them to retire it (ping)',
        run: () => void act({ type: 'ping', card: id, text: 'Retire this' }),
      });
    return out;
  }, [id, view, defs, setMode]);

  if (!id || !items.length) return null;
  const rect = anchor ?? document.querySelector(`[data-cid="${CSS.escape(id)}"]`)?.getBoundingClientRect();
  if (!rect) return null;
  return (
    <FloatMenu anchor={rect} items={items} title={defOf(defs, view, id)?.name} onClose={() => select(null)} />
  );
}
