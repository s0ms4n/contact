import { expect, test } from '@playwright/test';
import { PASSWORD, register, signOut, tiles } from './helpers';

const uniq = (p: string) => `${p}-${Date.now() % 1_000_000}`;

test.describe('finding other players', () => {
  test('the Players page lists shared collections, searches them, and opens one', async ({ browser }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const [a, b] = [await ctxA.newPage(), await ctxB.newPage()];
    const [nameA, nameB] = [uniq('pa'), uniq('pb')];
    await register(a, nameA);
    await register(b, nameB);

    // A puts something in their collection so the card counts are not zero
    await a.request.put('/api/collection/BP01-C01', { data: { qty: 3 } });

    await b.getByRole('link', { name: 'Players' }).click();
    await expect(b).toHaveURL(/\/players$/);
    const row = b.getByRole('link', { name: new RegExp(nameA) });
    await expect(row).toBeVisible();
    await expect(row).toContainText('1 different card');
    await expect(row).toContainText('3 copies');
    await expect(b.getByRole('link', { name: new RegExp(`^.*${nameB}.*View`) })).toHaveCount(0); // not yourself

    await b.getByLabel('Search players').fill(nameA.toUpperCase());
    await expect(b.getByRole('link', { name: /View/ })).toHaveCount(1);
    await b.getByLabel('Search players').fill('nobody-by-this-name');
    await expect(b.getByTestId('no-players')).toContainText('No shared collections match');
    await b.getByLabel('Search players').fill(nameA);
    await row.click();
    await expect(b).toHaveURL(new RegExp(`/collection/${nameA}$`));
    await expect(b.getByRole('heading', { name: new RegExp(`${nameA}.s collection`) })).toBeVisible();
    await b.getByRole('link', { name: /All players/ }).click();
    await expect(b).toHaveURL(/\/players$/);

    // once A makes it private, A disappears from the list
    await a.request.put('/api/me/settings', { data: { visibility: 'private' } });
    await b.reload();
    await b.getByLabel('Search players').fill(nameA);
    await expect(b.getByTestId('no-players')).toBeVisible();
    await ctxA.close();
    await ctxB.close();
  });

  test('the page needs an account', async ({ page }) => {
    await page.goto('/players');
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe('card size setting', () => {
  test('the slider changes how big cards are in the list, and is remembered', async ({ page }) => {
    await register(page, uniq('size'));
    const width = async () => {
      await page.goto('/cards');
      await expect(tiles(page).first()).toBeVisible();
      return (await tiles(page).first().boundingBox())!.width;
    };
    const normal = await width();

    await page.goto('/settings');
    await expect(page.getByTestId('card-size-value')).toHaveText('140px');
    await page.getByLabel('Card size').fill('240');
    await expect(page.getByTestId('card-size-value')).toHaveText('240px');
    const big = await width();
    expect(big).toBeGreaterThan(normal + 50);

    await page.goto('/settings');
    await page.getByLabel('Card size').fill('100');
    const small = await width();
    expect(small).toBeLessThan(normal - 15);

    // it survives a reload, and Reset puts it back
    await page.goto('/settings');
    await expect(page.getByTestId('card-size-value')).toHaveText('100px');
    await page.getByRole('button', { name: 'Reset' }).click();
    await expect(page.getByTestId('card-size-value')).toHaveText('140px');
    await signOut(page);
  });
});

test('the nav links to the PonyRec rules in a new tab', async ({ page }) => {
  await page.goto('/cards');
  const rules = page.getByRole('link', { name: /^Rules/ });
  await expect(rules).toHaveAttribute('href', 'https://ponyrec.net/rules');
  await expect(rules).toHaveAttribute('target', '_blank');
  await expect(rules).toHaveAttribute('rel', /noopener/);
});

test.describe('collections open with owned cards first', () => {
  const names = (page: import('@playwright/test').Page) =>
    page
      .locator('div.group > button')
      .evaluateAll((els) => els.slice(0, 6).map((e) => e.parentElement?.textContent ?? ''));

  test('your own, and another player’s, with a stable order while you add cards', async ({ browser }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const [a, b] = [await ctxA.newPage(), await ctxB.newPage()];
    const [nameA, nameB] = [uniq('oa'), uniq('ob')];
    await register(a, nameA);
    await register(b, nameB);
    // A owns two cards that are far apart in number order
    await a.request.put('/api/collection/BP01-C20', { data: { qty: 1 } });
    await a.request.put('/api/collection/BP02-C10', { data: { qty: 2 } });

    await a.goto('/collection');
    await expect(a.getByLabel('Sort by')).toHaveValue('owned');
    await expect.poll(async () => (await names(a))[0]).toContain('BP01-C20');
    expect((await names(a))[1]).toContain('BP02-C10');
    expect((await names(a))[2]).toContain('BP01-C01'); // then the rest, in number order

    // adding a card from the missing group does not move it under the cursor
    await a
      .getByRole('button', { name: /Add one/i })
      .nth(2)
      .click();
    await a.waitForTimeout(400);
    expect((await names(a))[2]).toContain('BP01-C01');

    // another player sees the same default
    await b.goto(`/collection/${nameA}`);
    await expect(b.getByLabel('Sort by')).toHaveValue('owned');
    // (now three owned cards, the one just added included, ahead of everything else)
    await expect.poll(async () => (await names(b))[0]).toContain('BP01-C01');
    expect((await names(b))[1]).toContain('BP01-C20');
    expect((await names(b))[2]).toContain('BP02-C10');
    expect((await names(b))[3]).toContain('BP01-C02');

    // the card list (not a collection) still starts in number order
    await b.goto('/cards');
    await expect(b.getByLabel('Sort by')).toHaveValue('number');
    await ctxA.close();
    await ctxB.close();
  });
});
