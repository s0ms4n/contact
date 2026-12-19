import { expect, test, type Page } from '@playwright/test';
import { count, freshUser, register, tiles, watchErrors } from './helpers';

const tile = (page: Page, n: number) => page.locator('div.group').nth(n);
const overall = (page: Page) => page.getByText(/^\d+ \/ \d+ cards \(\d+%\)$/);

test.describe('collection', () => {
  test('add copies from the grid, see progress, and keep them across a reload', async ({ page }) => {
    const errors = watchErrors(page);
    await register(page, 'col-alice');
    await page.getByRole('link', { name: 'Collection' }).click();
    await expect(page.getByRole('heading', { name: 'My collection' })).toBeVisible();
    await expect(overall(page)).toContainText('0 /');

    const first = tile(page, 0);
    await first.getByRole('button', { name: 'Add one copy' }).click();
    await first.getByRole('button', { name: 'Add one copy' }).click();
    await expect(first.getByText('×2')).toBeVisible();
    await expect(overall(page)).toContainText('1 /');
    // reload straight away, inside the save delay: the edit must not be lost
    await page.reload();
    await expect(tile(page, 0).getByText('×2')).toBeVisible();
    await expect(overall(page)).toContainText('1 /');

    const saved = page.waitForResponse(
      (r) => r.request().method() === 'PUT' && r.url().includes('/api/collection/'),
    );
    await tile(page, 0).getByRole('button', { name: 'Remove one copy' }).click();
    await tile(page, 0).getByRole('button', { name: 'Remove one copy' }).click();
    expect((await saved).ok()).toBe(true); // the save is debounced; wait for the last one to land
    await expect(tile(page, 0).getByText(/×\d/)).toHaveCount(0);
    await expect(overall(page)).toContainText('0 /');
    expect(errors).toEqual([]);
  });

  test('the owned and missing filters split the list', async ({ page }) => {
    await freshUser(page, 'col');
    await page.goto('/collection');
    await expect(tiles(page).first()).toBeVisible();
    const put = page.waitForResponse((r) => r.request().method() === 'PUT');
    await tile(page, 2).getByRole('button', { name: 'Add one copy' }).click();
    await put;
    const all = await count(page);
    await page.getByLabel('Ownership').selectOption('owned');
    await expect.poll(() => count(page)).toBe(1);
    await page.getByLabel('Ownership').selectOption('missing');
    await expect.poll(() => count(page)).toBe(all - 1);
  });

  test('the detail view edits normal and foil copies', async ({ page }) => {
    await freshUser(page, 'col');
    await page.goto('/collection');
    await tiles(page).first().click();
    const dlg = page.getByRole('dialog');
    await dlg.getByRole('button', { name: 'Add one foil copy' }).click();
    await dlg.getByRole('button', { name: 'Add one foil copy' }).click();
    await expect(dlg.getByRole('group', { name: 'Foil' })).toContainText('2');
    await page.keyboard.press('Escape');
    await expect(tile(page, 0).getByText('×2')).toBeVisible(); // foil copies count toward "owned"
  });

  test('imports a pasted list, reports unknown cards, and exports CSV', async ({ page }) => {
    await freshUser(page, 'col');
    await page.goto('/collection');
    await page.getByRole('button', { name: 'Import…' }).click();
    const dlg = page.getByRole('dialog', { name: 'Import cards' });
    await dlg
      .getByLabel('Cards to import')
      .fill('number,qty,foil\nBP01-C05,3,1\n2x BP01-C06\nNOPE-99,4\nnot a card');
    await expect(dlg.getByText(/3 card lines found, 2 skipped|3 card lines found, 1 skipped/)).toBeVisible();
    await dlg.getByRole('button', { name: 'Import', exact: true }).click();
    await expect(dlg.getByText(/Imported 2 cards\./)).toBeVisible();
    await expect(dlg.getByText(/1 not recognised: NOPE-99/)).toBeVisible();
    await dlg.getByRole('button', { name: 'Close' }).click();

    const dl = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export CSV' }).click();
    const file = await dl;
    expect(file.suggestedFilename()).toBe('contact-collection.csv');
    const text = await (await import('node:fs/promises')).readFile((await file.path())!, 'utf8');
    expect(text.startsWith('number,qty,foil\n')).toBe(true);
    expect(text).toContain('BP01-C05,3,1');
    expect(text).toContain('BP01-C06,2,0');
  });

  test('other players can view a public collection read-only; private looks missing', async ({
    browser,
    page,
  }) => {
    const alice = await freshUser(page, 'alice');
    await page.goto('/collection');
    const put = page.waitForResponse((r) => r.request().method() === 'PUT');
    await tile(page, 0).getByRole('button', { name: 'Add one copy' }).click();
    await put;

    const bobCtx = await browser.newContext();
    const bob = await bobCtx.newPage();
    await register(bob, 'col-bob');
    await bob.goto(`/collection/${alice}`);
    await expect(bob.getByRole('heading', { name: new RegExp(`${alice}.s collection`) })).toBeVisible();
    await expect(bob.getByText(/^[1-9]\d* \/ \d+ cards/)).toBeVisible();
    await expect(bob.getByRole('button', { name: 'Add one copy' })).toHaveCount(0); // read-only

    await page.goto('/collection');
    await page.getByRole('button', { name: /Visible to other players/ }).click();
    await expect(page.getByRole('button', { name: /Private/ })).toBeVisible();
    await bob.reload();
    await expect(bob.getByText(/no public collection/)).toBeVisible();
    await bob.goto('/collection/nobody-here');
    await expect(bob.getByText(/no public collection/)).toBeVisible();
    // the owner can still view their own page by name
    await page.goto(`/collection/${alice}`);
    await expect(page.getByRole('heading', { name: 'My collection' })).toBeVisible();
    await bobCtx.close();
  });
});
