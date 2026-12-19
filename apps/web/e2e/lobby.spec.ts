import { expect, test } from '@playwright/test';
import { makeLegalDeck, newPlayer, startGame, watchErrors } from './helpers';

test.describe('lobby', () => {
  test('host creates a table, a friend joins by code, both pick decks and the game starts', async ({
    browser,
  }) => {
    const host = await newPlayer(browser, 'host');
    const guest = await newPlayer(browser, 'guest');
    const errors = [watchErrors(host.page), watchErrors(guest.page)];
    const hostDeck = await makeLegalDeck(host.page, 'Host deck');
    const guestDeck = await makeLegalDeck(guest.page, 'Guest deck');

    await host.page.goto('/play');
    await host.page.getByRole('button', { name: 'Create a table' }).click();
    const code = (await host.page.getByTestId('table-code').textContent())!.trim();
    expect(code).toMatch(/^[A-Z0-9]{5}$/);
    await expect(host.page.getByLabel(`Seat 1: ${host.username}`)).toContainText('you');
    await expect(host.page.getByLabel('Seat 2: empty')).toBeVisible();
    await expect(host.page.getByRole('button', { name: 'Ready', exact: true })).toBeDisabled(); // no deck yet

    await guest.page.goto('/play');
    await guest.page.getByLabel('Table code').fill(code.toLowerCase()); // typed in lower case
    await guest.page.getByRole('button', { name: 'Join', exact: true }).click();
    await expect(guest.page.getByTestId('table-code')).toHaveText(code);
    await expect(host.page.getByLabel(`Seat 2: ${guest.username}`)).toBeVisible();
    await expect(guest.page.getByLabel(`Seat 1: ${host.username}`)).toBeVisible();

    await host.page.getByLabel('Your deck').selectOption(hostDeck);
    await expect(host.page.getByLabel(`Seat 1: ${host.username}`)).toContainText('Host deck');
    await expect(guest.page.getByLabel(`Seat 1: ${host.username}`)).toContainText('Host deck');
    await host.page.getByRole('button', { name: 'Ready', exact: true }).click();
    await expect(
      guest.page.getByText(`Waiting for`).or(guest.page.getByText('Choose your deck.')),
    ).toBeVisible();
    await expect(guest.page.getByLabel(`Seat 1: ${host.username}`)).toContainText('Ready');

    await guest.page.getByLabel('Your deck').selectOption(guestDeck);
    await guest.page.getByRole('button', { name: 'Ready', exact: true }).click();
    for (const p of [host.page, guest.page]) {
      await expect(p).toHaveURL(/\/table$/);
      await expect(p.getByTestId('table-status')).toContainText(/Turn \d+/);
    }
    expect(errors.flat()).toEqual([]);
    await host.context.close();
    await guest.context.close();
  });

  test('an invite link joins the table; a full table and a wrong code say so', async ({ browser }) => {
    const host = await newPlayer(browser, 'host');
    await host.page.goto('/play');
    await host.page.getByRole('button', { name: 'Create a table' }).click();
    const code = (await host.page.getByTestId('table-code').textContent())!.trim();

    const friend = await newPlayer(browser, 'friend');
    await friend.page.goto(`/join/${code}`);
    await expect(friend.page).toHaveURL(/\/play$/);
    await expect(friend.page.getByTestId('table-code')).toHaveText(code);

    const late = await newPlayer(browser, 'late');
    await late.page.goto(`/join/${code}`);
    await expect(late.page.getByText('That table is already full.')).toBeVisible();
    await late.page.getByRole('link', { name: 'Back to Play' }).click();
    await late.page.getByLabel('Table code').fill('ZZZZZ');
    await late.page.getByRole('button', { name: 'Join', exact: true }).click();
    await expect(late.page.getByRole('alert')).toContainText('There is no table with that code.');
    for (const x of [host, friend, late]) await x.context.close();
  });

  test('only legal decks can be taken to a table', async ({ browser }) => {
    const host = await newPlayer(browser, 'host');
    await host.page.request.post('/api/decks', {
      data: { name: 'Half done', list: { mainCharacter: null, main: [], scene: [], story: [] } },
    });
    await makeLegalDeck(host.page, 'Finished');
    await host.page.goto('/play');
    await host.page.getByRole('button', { name: 'Create a table' }).click();
    const half = host.page.getByRole('option', { name: /Half done/ });
    await expect(half).toBeDisabled();
    await expect(half).toContainText('to fix');
    await expect(host.page.getByRole('option', { name: 'Finished' })).toBeEnabled();
    await host.context.close();
  });

  test('your last deck is picked for you next time', async ({ browser }) => {
    const host = await newPlayer(browser, 'host');
    const id = await makeLegalDeck(host.page, 'My usual');
    await host.page.goto('/play');
    await host.page.getByRole('button', { name: 'Create a table' }).click();
    await host.page.getByLabel('Your deck').selectOption(id);
    await host.page.getByRole('button', { name: 'Leave table' }).click();
    await host.page.getByRole('button', { name: 'Create a table' }).click();
    await expect(host.page.getByLabel(`Seat 1: ${host.username}`)).toContainText('My usual');
    await host.context.close();
  });

  test('reloading in the middle of a game puts you back in it; conceding ends it for both', async ({
    browser,
  }) => {
    const g = await startGame(browser);
    await g.host.page.reload();
    await expect(g.host.page).toHaveURL(/\/table$/);
    await expect(g.host.page.getByTestId('table-status')).toContainText(/Turn \d+/);

    await g.guest.page.getByRole('button', { name: /^(Concede|Leave)$/ }).click(); // "Leave" while still in setup
    await g.guest.page.getByRole('button', { name: 'Yes' }).click();
    await expect(g.host.page.getByTestId('over')).toBeVisible();
    await g.close();
  });

  test('the lobby needs an account', async ({ page }) => {
    await page.goto('/play');
    await expect(page).toHaveURL(/\/login$/);
    await page.goto('/join/ABCDE');
    await expect(page).toHaveURL(/\/login$/);
  });
});
