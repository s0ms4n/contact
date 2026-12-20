import { expect, test } from '@playwright/test';
import { cardEl, doAction, ensureInHand, gameView, register, search, startAndKeep, tiles } from './helpers';

test.describe('Story cards are landscape', () => {
  test('in the card browser, its detail view and the deck builder', async ({ page }) => {
    await register(page, `story-${Date.now() % 100000}`);
    await page.goto('/cards');
    await search(page, 'BP02-C25'); // a Story card
    const art = tiles(page).first().locator('.card-ph');
    const box = (await art.boundingBox())!;
    expect(box.width).toBeGreaterThan(box.height); // wider than tall
    expect(box.width / box.height).toBeGreaterThan(1.3);
    expect(box.width / box.height).toBeLessThan(1.5);

    await tiles(page).first().click();
    const big = (await page.getByRole('dialog').locator('.card-ph').boundingBox())!;
    expect(big.width).toBeGreaterThan(big.height);
    await page.keyboard.press('Escape');

    // a character next to it is still portrait
    await search(page, 'Twilight');
    const portrait = (await tiles(page).first().locator('.card-ph').boundingBox())!;
    expect(portrait.height).toBeGreaterThan(portrait.width);
  });

  test('at the table the Story row is drawn landscape for both players', async ({ browser }) => {
    const g = await startAndKeep(browser);
    for (const p of [g.first.page, g.second.page]) {
      const stories: string[] = await p.evaluate(() => {
        const v = (window as any).__contact.socket.getState().game.view;
        return [...v.players[v.viewer].stories, ...v.players[1 - v.viewer].stories];
      });
      expect(stories.length).toBe(8);
      for (const id of stories) {
        const box = (await cardEl(p, id).locator('.card-ph').first().boundingBox())!;
        expect(box.width, `story ${id}`).toBeGreaterThan(box.height);
      }
    }
    await g.close();
  });
});

test.describe('tokens at the table', () => {
  test('the Tokens button lists each token once and puts it on a chosen character, for both players to see', async ({
    browser,
  }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const b = g.second.page;

    // no character in play yet: the dialog explains, and nothing can be picked
    await a.getByRole('button', { name: 'Tokens' }).click();
    await expect(a.getByRole('dialog')).toContainText('put a character into play first');
    await expect(a.getByRole('button', { name: 'Add Treat' })).toBeDisabled();
    await a.keyboard.press('Escape');

    const id = await ensureInHand(a, 'character');
    await doAction(a, { type: 'play', card: id, force: true });
    await a.getByRole('button', { name: 'Tokens' }).click();
    await expect(a.getByRole('button', { name: 'Add Treat' })).toHaveCount(1); // four Treat printings, one entry
    await expect(a.getByRole('button', { name: /^Add .*Present$/ })).toHaveCount(6);
    await a.getByRole('button', { name: 'Add Treat' }).click();
    await expect(a.getByRole('status')).toContainText('Click one of your characters to put the Treat on');
    await cardEl(a, id).click();

    const attached = (page: typeof a) =>
      page.evaluate((host) => {
        const v = (window as any).__contact.socket.getState().game.view;
        return Object.values(v.cards).some((c: any) => c.attachedTo === host && c.number.startsWith('TK0'));
      }, id);
    await expect.poll(() => attached(a)).toBe(true);
    await expect.poll(() => attached(b)).toBe(true); // the opponent sees it too
    expect((await gameView(a))!.adventure).toContain(id);

    // Escape cancels a half-finished token
    await a.getByRole('button', { name: 'Tokens' }).click();
    await a
      .getByRole('dialog')
      .getByRole('button', { name: /^Add .*Present$/ })
      .first()
      .click();
    await a.keyboard.press('Escape');
    await expect(a.getByRole('status')).toHaveCount(0);
    await g.close();
  });
});
