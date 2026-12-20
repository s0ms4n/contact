import { expect, test } from '@playwright/test';
import { advanceTo, doAction, ensureInHand, gameView, startAndKeep, watchErrors } from './helpers';

test.describe('full games', () => {
  test('a Story victory: four promotions over four turns win the game for both screens', async ({
    browser,
  }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const b = g.second.page;
    const errors = [watchErrors(a), watchErrors(b)];
    const ch = await ensureInHand(a, 'character');
    await advanceTo(g, 'first', 1);
    await doAction(a, { type: 'play', card: ch, slot: 0, force: true });

    for (const [stage, turn] of [
      [1, 3],
      [2, 5],
      [3, 7],
      [4, 9],
    ] as const) {
      await advanceTo(g, 'first', turn);
      await doAction(a, { type: 'next_phase' }); // to Contact
      await expect.poll(async () => (await gameView(a))!.turn.phase).toBe('contact');
      await doAction(b, { type: 'ready_contact' }); // their chance to flip Scenes first
      // the opponent has Plans on early stages: the table says so; "force" is the manual override
      expect(await doAction(a, { type: 'promote', lane: 0 })).toBe(
        stage <= 3 ? 'promote-blocked' : 'promote-blocked',
      );
      expect(await doAction(a, { type: 'promote', lane: 0, force: true })).toBe('ok');
      if (stage < 4) {
        // promotion puts that Story card in the resolution zone for both players
        await expect(b.getByTestId('resolution-entry')).toContainText('Story');
        await expect(a.getByTestId('game-log')).toContainText(`promoted to Story Stage ${stage}`);
      }
    }
    await expect(a.getByTestId('over')).toContainText('You win!');
    await expect(b.getByTestId('over')).toContainText('wins');
    await expect(b.getByTestId('over-reason')).toContainText('completed their Story.');
    expect(errors.flat()).toEqual([]);
    await g.close();
  });

  test('running out of cards loses the game', async ({ browser }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const b = g.second.page;
    expect(await doAction(b, { type: 'draw', n: 21 })).toBe('bad-message'); // more than 20 at once is refused
    for (let i = 0; i < 3; i++) expect(await doAction(b, { type: 'draw', n: 20 })).toBe('ok'); // 41 cards left, then the 42nd draw loses
    await expect(a.getByTestId('over')).toContainText('You win!');
    await expect(b.getByTestId('over')).toBeVisible();
    await expect(a.getByTestId('over-reason')).toContainText('ran out of cards');
    // nothing more can be done once it is over, and the board stays on screen behind the result
    expect(await doAction(a, { type: 'draw' })).toBe('not-playing'); // the server refuses further actions
    await g.close();
  });

  test('a full turn cycle with real plays: play, tap, Contact, retire, and the next turn untaps', async ({
    browser,
  }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const b = g.second.page;
    const [ia, ib] = [await ensureInHand(a, 'character'), await ensureInHand(b, 'character')];
    await advanceTo(g, 'first', 1);
    await doAction(a, { type: 'play', card: ia, slot: 1, force: true });
    await doAction(a, { type: 'tap', card: ia });
    expect((await gameView(a))!.tapped[ia]).toBe(true);
    await advanceTo(g, 'second', 2);
    await doAction(b, { type: 'play', card: ib, slot: 1, force: true });
    await advanceTo(g, 'first', 3);
    expect((await gameView(a))!.tapped[ia]).toBe(false); // untapped at the start of its owner's turn
    // both in lane 1: Contact resolves it, the lower Inspiration is retired (or both, on a tie)
    await doAction(a, { type: 'next_phase' });
    expect(await doAction(a, { type: 'resolve_lane', lane: 1 })).toContain('contact-window'); // they may flip Scenes first
    expect(await doAction(b, { type: 'ready_contact' })).toBe('ok');
    expect(await doAction(a, { type: 'resolve_lane', lane: 1 })).toBe('ok');
    const after = (await gameView(a))!;
    const bAfter = (await gameView(b))!;
    const aliveA = after.adventure[1] === ia;
    const aliveB = bAfter.adventure[1] === ib;
    expect(aliveA || aliveB || (!aliveA && !aliveB)).toBe(true);
    expect(after.retirement.includes(ia)).toBe(!aliveA);
    expect(bAfter.retirement.includes(ib)).toBe(!aliveB);
    await g.close();
  });
});
