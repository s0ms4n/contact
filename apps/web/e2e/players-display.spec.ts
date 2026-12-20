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
