import { expect, test } from '@playwright/test';
import {
  cardEl,
  chooseFirst,
  doAction,
  gameView,
  handCardOfType,
  menuItem,
  startAndKeep,
  startGame,
  watchErrors,
} from './helpers';

test.describe('game table', () => {
  test('opening hands: you see yours, the opponent only sees backs; a mulligan is final', async ({
    browser,
  }) => {
    const g = await startGame(browser);
    const errors = [watchErrors(g.host.page), watchErrors(g.guest.page)];
    const { page } = g.host;
    await expect(page.getByTestId('setup')).toBeVisible();
    // the first thing on the table is the opening roll: two dice, and the higher roller chooses
    await expect(page.getByTestId('opening-roll')).toBeVisible();
    await expect(page.getByTestId('opening-roll').getByTestId('d20-value')).toHaveCount(2);
    await expect(page.getByRole('button', { name: 'Keep' })).toHaveCount(0); // no hands yet
    await chooseFirst(g);
    await expect(page.getByTestId('first-player')).toBeVisible();
    await expect(g.guest.page.getByTestId('first-player')).toBeVisible();
    await expect(page.getByTestId('setup').locator('[data-cid]')).toHaveCount(5);
    const before = (await gameView(page))!.hand.join();
    await page.getByRole('button', { name: 'Mulligan' }).click();
    await expect.poll(async () => (await gameView(page))!.hand.join()).not.toBe(before);
    // a mulligan is final: you are ready, and cannot choose again
    await expect(page.getByText('Waiting for your opponent')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mulligan' })).toHaveCount(0);
    await g.guest.page.getByRole('button', { name: 'Keep' }).click();
    for (const p of [g.host.page, g.guest.page]) await expect(p.getByTestId('board')).toBeVisible();

    // the secret stays secret: the opponent's hand cards are not even in the data the client received
    const mine = (await gameView(g.host.page))!;
    const theirs = (await gameView(g.guest.page))!;
    expect(mine.hand).toHaveLength(5);
    expect(theirs.oppHand.every((id) => id === '?')).toBe(true);
    for (const id of mine.hand) expect(theirs.known).not.toContain(id);
    await expect(g.guest.page.getByTestId('opp-hand').locator('[data-cid]')).toHaveCount(0);
    await expect(g.host.page.getByTestId('my-hand').locator('[data-cid]')).toHaveCount(5);
    expect(errors.flat()).toEqual([]);
    await g.close();
  });

  test('playing a character puts it in a slot for both players, and tapping shows on both screens', async ({
    browser,
  }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const b = g.second.page;
    const id = await handCardOfType(a, 'character');
    test.skip(!id, 'no character in the opening hand');
    await cardEl(a, id!).click();
    await menuItem(a, 'Play without paying').click();
    await expect(a.getByTestId('my-slot-0').locator(`[data-cid="${id}"]`)).toBeVisible();
    await expect(b.getByTestId('opp-slot-0').locator(`[data-cid="${id}"]`)).toBeVisible(); // seen by the other side
    await expect(a.getByTestId('game-log')).toContainText('You played');
    await expect(b.getByTestId('game-log')).toContainText('played');

    await cardEl(a, id!).click();
    await menuItem(a, 'Tap').click();
    await expect(cardEl(a, id!)).toHaveAttribute('aria-label', /tapped/);
    await expect(cardEl(b, id!)).toHaveAttribute('aria-label', /tapped/);
    await cardEl(a, id!).click();
    await menuItem(a, 'Untap').click();
    await expect(cardEl(b, id!)).not.toHaveAttribute('aria-label', /tapped/);
    await g.close();
  });

  test('your opponent’s cards cannot be moved, only pointed at', async ({ browser }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const b = g.second.page;
    const id = await handCardOfType(a, 'character');
    test.skip(!id, 'no character in the opening hand');
    await cardEl(a, id!).click();
    await menuItem(a, 'Play without paying').click();
    await expect(b.getByTestId('opp-slot-0').locator(`[data-cid="${id}"]`)).toBeVisible();

    const theirCard = cardEl(b, id!);
    await expect(theirCard).toHaveAttribute('draggable', 'false');
    await theirCard.click();
    const items = await b.getByRole('menuitem').allTextContents();
    expect(items.join('|')).toMatch(/Ping this card/);
    expect(items.join('|')).toMatch(/arrow/i);
    expect(items.join('|')).not.toMatch(/Tap|Retire|Return|To Retirement/);
    await menuItem(b, 'Ask them to retire it (ping)').click();
    await expect(a.getByText('Retire this')).toBeVisible(); // the owner sees the request and retires it themselves
    await g.close();
  });

  test('pings and arrows are seen by both players and fade away', async ({ browser }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const b = g.second.page;
    const id = await handCardOfType(a, 'character');
    test.skip(!id, 'no character in the opening hand');
    await cardEl(a, id!).click();
    await menuItem(a, 'Play without paying').click();
    const mine = cardEl(a, id!);
    await mine.click({ modifiers: ['Alt'] }); // alt-click pings
    await expect(a.getByTestId('fx-ping')).toBeVisible();
    await expect(b.getByTestId('fx-ping')).toBeVisible();
    const seq = (await gameView(a))!.turn; // fx do not change the game
    expect(seq.n).toBe(1);

    // arrow from my character to one of their Story cards
    await mine.click();
    await menuItem(a, /Draw an arrow/).click();
    await expect(a.getByRole('status').filter({ hasText: 'Click the card to point' })).toBeVisible();
    // the opponent's Story card is at the top of the table
    await a.getByTestId('opp-story').locator('[data-cid]').first().click();
    await expect(b.getByTestId('fx-arrow')).toBeVisible();
    await expect(b.getByTestId('fx-arrow')).toHaveCount(0, { timeout: 8000 });
    await expect(b.getByTestId('fx-ping')).toHaveCount(0, { timeout: 8000 });
    await g.close();
  });

  test('showing a card in the resolution zone: both see it, the owner can end it', async ({ browser }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const b = g.second.page;
    const id = (await gameView(a))!.hand[0]!;
    await cardEl(a, id).click();
    await menuItem(a, 'Show in the resolution zone').click();
    for (const p of [a, b]) await expect(p.getByTestId('resolution-entry')).toHaveCount(1);
    await expect(b.getByTestId('resolution-entry')).toContainText('opponent');
    await expect(b.getByTestId('resolution-entry').getByRole('button', { name: 'Done' })).toHaveCount(0); // only the owner ends it
    // the card is still in the owner's hand, and the opponent can see that one card and no other
    const mine = (await gameView(a))!;
    expect(mine.hand).toContain(id);
    const known = (await gameView(b))!.known;
    expect(known).toContain(id);
    for (const other of mine.hand.filter((h) => h !== id)) expect(known).not.toContain(other);
    await a.getByTestId('resolution-entry').getByRole('button', { name: 'Done' }).click();
    for (const p of [a, b]) await expect(p.getByTestId('resolution-entry')).toHaveCount(0);
    // once it ends, the card is hidden from the opponent again
    await expect.poll(async () => (await gameView(b))!.known).not.toContain(id);
    await g.close();
  });

  test('turns pass, the other player draws, and only the active player can advance the phase', async ({
    browser,
  }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const b = g.second.page;
    await expect(b.getByRole('button', { name: /Go to Contact|End Contact|Pass the turn/ })).toBeDisabled();
    const handBefore = (await gameView(b))!.hand.length;
    // the first two turns have no Contact Phase: one press goes to the End Phase, another passes the turn
    await a.getByRole('button', { name: /Go to Contact/ }).click();
    await expect(a.getByRole('button', { name: /Pass the turn/ })).toBeVisible();
    await a.getByRole('button', { name: /Pass the turn/ }).click();
    await expect(b.getByTestId('turn-info')).toContainText('Your turn');
    await expect.poll(async () => (await gameView(b))!.hand.length).toBe(handBefore + 1); // a normal draw for the second player
    await expect(b.getByTestId('game-log')).toContainText('Turn 2');
    await g.close();
  });

  test('chat reaches the other player and flags unread messages', async ({ browser }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const b = g.second.page;
    await a.getByRole('tab', { name: 'Chat' }).click();
    await a.getByLabel('Chat message').fill('good luck!');
    await a.getByRole('button', { name: 'Send' }).click();
    await expect(a.getByTestId('chat-list')).toContainText('good luck!');
    await expect(b.getByRole('tab', { name: /Chat/ })).toContainText('1'); // unread badge on the other side
    await b.getByRole('tab', { name: /Chat/ }).click();
    await expect(b.getByTestId('chat-list')).toContainText('good luck!');
    await g.close();
  });

  test('undoing your own move is immediate; undoing past the opponent’s move needs their agreement', async ({
    browser,
  }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const b = g.second.page;
    const id = await handCardOfType(a, 'character');
    test.skip(!id, 'no character in the opening hand');
    await cardEl(a, id!).click();
    await menuItem(a, 'Play without paying').click();
    await expect(a.getByTestId('my-slot-0').locator('[data-cid]')).toBeVisible();

    // nobody else has moved since: no question asked
    await a.getByRole('button', { name: 'Undo' }).click();
    await expect(a.getByTestId('my-slot-0').locator('[data-cid]')).toHaveCount(0);
    await expect(b.getByTestId('undo-bar')).toHaveCount(0);
    expect((await gameView(a))!.hand).toContain(id!); // back in hand

    // now the opponent acts after me: taking mine back would take theirs back too
    await cardEl(a, id!).click();
    await menuItem(a, 'Play without paying').click();
    await expect(a.getByTestId('my-slot-0').locator('[data-cid]')).toBeVisible();
    expect(await doAction(b, { type: 'draw' })).toBe('ok');
    await a.getByRole('button', { name: 'Undo' }).click();
    await expect(a.getByTestId('undo-bar')).toContainText('Waiting for');
    await expect(b.getByTestId('undo-bar')).toContainText('wants to undo');
    await b.getByRole('button', { name: 'Decline' }).click();
    await expect(a.getByTestId('undo-bar')).toHaveCount(0);
    await expect(a.getByTestId('my-slot-0').locator('[data-cid]')).toBeVisible(); // nothing changed

    await a.getByRole('button', { name: 'Undo' }).click();
    await b.getByRole('button', { name: 'Allow' }).click();
    await expect(a.getByTestId('my-slot-0').locator('[data-cid]')).toHaveCount(0);
    await g.close();
  });

  test('conceding ends the game for both and a rematch returns to the lobby', async ({ browser }) => {
    const g = await startAndKeep(browser);
    await g.first.page.getByRole('button', { name: 'Concede' }).click();
    await g.first.page.getByRole('button', { name: 'Yes' }).click();
    // the conceding player stays at the table and sees the result
    await expect(g.first.page.getByTestId('over')).toContainText('wins');
    await expect(g.first.page).toHaveURL(/\/table/);
    await expect(g.second.page.getByTestId('over')).toContainText('You win!');
    await g.second.page.getByRole('button', { name: 'Rematch' }).click();
    for (const p of [g.host.page, g.guest.page]) await expect(p).toHaveURL(/\/play$/);
    await g.close();
  });
});
