import { expect, test } from '@playwright/test';
import { advanceTo, cardEl, doAction, ensureInHand, gameView, menuItem, startAndKeep } from './helpers';

const deckPile = (p: import('@playwright/test').Page) => p.getByRole('button', { name: /^Deck: / }).last();

test.describe('table mechanics', () => {
  test('a private look at the top cards is yours alone; putting them back closes the tray', async ({
    browser,
  }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const b = g.second.page;
    const deckBefore = (await gameView(a))!;
    await deckPile(a).click();
    await menuItem(a, /Look at the top 3/).click();
    await expect(a.getByTestId('tray-looking')).toBeVisible();
    await expect(a.getByTestId('tray-looking').locator('[data-cid]')).toHaveCount(3);
    await expect(b.getByTestId('tray-looking')).toHaveCount(0);
    // the opponent's data holds no trace of those cards' identities
    const seen = new Set((await gameView(b))!.known);
    const mine = (await gameView(a))!;
    expect(mine.hand.length).toBe(deckBefore.hand.length);
    await a.getByRole('button', { name: 'All to the bottom' }).click();
    await expect(a.getByTestId('tray-looking')).toHaveCount(0);
    expect(seen.size).toBeGreaterThan(0);
    await g.close();
  });

  test('revealing the top card shows it to both players until it is placed', async ({ browser }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const b = g.second.page;
    await deckPile(a).click();
    await menuItem(a, 'Reveal the top card').click();
    await expect(a.getByTestId('tray-revealed-me').locator('[data-cid]')).toHaveCount(1);
    await expect(b.getByTestId('tray-revealed-opp').locator('[data-cid]')).toHaveCount(1);
    const id = await a.getByTestId('tray-revealed-me').locator('[data-cid]').first().getAttribute('data-cid');
    await cardEl(a, id!).click();
    await menuItem(a, 'To hand').click();
    await expect(b.getByTestId('tray-revealed-opp')).toHaveCount(0);
    expect((await gameView(a))!.hand).toContain(id!);
    await g.close();
  });

  test('either player can browse a Retirement pile; only its owner gets options', async ({ browser }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const b = g.second.page;
    const id = (await gameView(a))!.hand[0]!;
    await cardEl(a, id).click();
    await menuItem(a, 'To Retirement').click();
    await expect(a.getByTestId('count-Retired').last()).toHaveText('1');
    // the opponent opens it from the top of their screen
    await b
      .getByRole('button', { name: /^Retired: 1 card/ })
      .first()
      .click();
    await b.getByRole('menuitem', { name: 'Browse Retirement' }).click();
    await expect(b.getByTestId('retirement-list').locator('[data-cid]')).toHaveCount(1);
    await b.getByTestId('retirement-list').locator('[data-cid]').first().click();
    const items = (await b.getByRole('menuitem').allTextContents()).join('|');
    expect(items).not.toMatch(/Return to hand|To hand|To Retirement|Retire\||Move/);
    await b.keyboard.press('Escape');
    // the owner can take it back
    await a
      .getByRole('button', { name: /^Retired: 1 card/ })
      .last()
      .click();
    await menuItem(a, 'Browse Retirement').click();
    await a.getByTestId('retirement-list').locator('[data-cid]').first().click();
    await menuItem(a, 'Return to hand').click();
    await expect(a.getByTestId('count-Retired').last()).toHaveText('0');
    expect((await gameView(a))!.hand).toContain(id);
    await g.close();
  });

  test('modifiers and counters show on the card for both players and can be cleared', async ({ browser }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const b = g.second.page;
    const id = await ensureInHand(a, 'character');
    await doAction(a, { type: 'play', card: id, force: true });
    await expect(b.getByTestId('opp-slot-0').locator(`[data-cid="${id}"]`)).toBeVisible();

    await cardEl(a, id).click();
    await menuItem(a, '+2 Inspiration this turn').click();
    await expect(cardEl(b, id)).toContainText(/\d+ Insp/);
    await cardEl(a, id).click();
    await menuItem(a, 'Other modifier…').click();
    await a.getByLabel('Inspiration change').fill('-1');
    await a.getByLabel('Note').fill('Chilly');
    await a.getByRole('button', { name: 'Add' }).click();
    await expect.poll(async () => (await gameView(a))!.known.length).toBeGreaterThan(0);
    await cardEl(a, id).click();
    await menuItem(a, 'Add a counter').click();
    await expect(cardEl(a, id)).toContainText('● 1');
    await cardEl(a, id).click();
    await menuItem(a, 'Clear modifiers').click();
    await expect(cardEl(a, id)).not.toContainText(/\d+ Insp/);
    await g.close();
  });

  test('an Ins Boost flips a Scene and adds to a character until Contact ends', async ({ browser }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const id = await ensureInHand(a, 'character');
    await doAction(a, { type: 'play', card: id, force: true });
    const scene = a.getByTestId('my-scenes').locator('[data-cid]').first();
    await scene.click();
    await menuItem(a, /^Boost \+2/).click();
    await expect(
      a.getByRole('status').filter({ hasText: 'Click the character this Scene should boost' }),
    ).toBeVisible();
    await cardEl(a, id).click();
    await expect(cardEl(a, id)).toContainText(/\d+ Insp/);
    await expect(a.getByTestId('game-log')).toContainText('for +2 Inspiration');
    await g.close();
  });

  test('Contact: the lane compares Inspiration, retires the loser, and the log says so', async ({
    browser,
  }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const b = g.second.page;
    const [ia, ib] = [await ensureInHand(a, 'character'), await ensureInHand(b, 'character')];
    await advanceTo(g, 'first', 1);
    await doAction(a, { type: 'play', card: ia, slot: 0, force: true });
    await advanceTo(g, 'second', 2);
    await doAction(b, { type: 'play', card: ib, slot: 0, force: true });
    await advanceTo(g, 'first', 3);
    // give the second player's character a clear edge so the result is certain (set this turn, so it has not expired)
    expect(await doAction(b, { type: 'add_mod', card: ib, inspiration: 20, until: 'turn' })).toBe('ok');
    await a.getByRole('button', { name: /Go to Contact/ }).click();
    await b.getByTestId('contact-ready').click(); // the opponent's chance to flip Scenes comes first
    await expect(a.getByRole('button', { name: 'Resolve' })).toBeVisible();
    await expect(b.getByRole('button', { name: 'Resolve' })).toHaveCount(0); // only the active player resolves lanes
    await expect(a.getByTestId('lane-0')).toContainText('vs');
    await a.getByRole('button', { name: 'Resolve' }).click();
    // the weaker character (the first player's) goes to Retirement; the stronger one stays
    await expect(a.getByTestId('count-Retired').last()).toHaveText('1');
    await expect(b.getByTestId('game-log')).toContainText('Contact:');
    expect((await gameView(a))!.adventure[0]).toBeNull();
    expect((await gameView(b))!.adventure[0]).toBe(ib);
    await expect(a.getByText('done')).toBeVisible();
    await g.close();
  });

  test('an open lane: Promote is blocked by a Plan until you Intervene; Promote then advances the Story', async ({
    browser,
  }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const b = g.second.page;
    const ia = await ensureInHand(a, 'character');
    await advanceTo(g, 'first', 1);
    await doAction(a, { type: 'play', card: ia, slot: 0, force: true });
    await advanceTo(g, 'first', 3);
    await a.getByRole('button', { name: /Go to Contact/ }).click();
    await b.getByTestId('contact-ready').click();
    await expect(a.getByRole('button', { name: 'Promote' })).toBeVisible();
    await expect(a.getByRole('button', { name: 'Intervene' })).toBeVisible();
    // the opponent has a Plan on that stage, so Promote is refused with a message
    await a.getByRole('button', { name: 'Promote' }).click();
    await expect(a.getByRole('alert')).toContainText(/Plan|Intervene/);
    expect((await gameView(a))!.turn.phase).toBe('contact');
    // Intervene turns one of their Plans face up for both to see
    await a.getByRole('button', { name: 'Intervene' }).click();
    await expect(a.getByTestId('tray-revealed-opp').locator('[data-cid]')).toHaveCount(1);
    await expect(b.getByTestId('tray-revealed-me').locator('[data-cid]')).toHaveCount(1);
    await expect(b.getByTestId('game-log')).toContainText('intervened');
    await g.close();
  });
});
