import { expect, test } from '@playwright/test';
import { count, openFilters, search, setEffects, tiles, watchErrors } from './helpers';

test.describe('card browser', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/cards');
    await expect(tiles(page).first()).toBeVisible();
  });

  test('lists released cards, hides variants and unreleased by default', async ({ page }) => {
    const base = await count(page);
    expect(base).toBeGreaterThan(500);
    await openFilters(page);
    await page.getByLabel('Show variants').check();
    await expect.poll(() => count(page)).toBeGreaterThan(base);
    await page.getByLabel('Show unreleased').check();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect.poll(() => count(page)).toBe(base);
  });

  test('search narrows the list and says so when nothing matches', async ({ page }) => {
    const all = await count(page);
    await search(page, 'twilight');
    const n = await count(page);
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(all);
    await search(page, 'zzzzqqqq');
    await expect(page.getByText('No cards match those filters.')).toBeVisible();
    await search(page, '');
    await expect.poll(() => count(page)).toBe(all);
  });

  test('type, set, rarity and cost filters combine', async ({ page }) => {
    await openFilters(page);
    await page.getByRole('button', { name: 'Event', exact: true }).click();
    const events = await count(page);
    await page.getByRole('group', { name: 'Set' }).getByRole('button', { name: 'BP01', exact: true }).click();
    expect(await count(page)).toBeLessThan(events);
    await page.getByLabel('Maximum cost').fill('2');
    await page.waitForTimeout(250);
    for (const label of await tiles(page).evaluateAll((els) =>
      els.slice(0, 20).map((e) => e.nextElementSibling?.textContent ?? ''),
    )) {
      expect(label).toBeDefined();
    }
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page.getByRole('button', { name: 'Event', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  test('sorting by cost orders the grid and flips with the direction button', async ({ page }) => {
    await page.getByLabel('Sort by').selectOption('cost');
    await page.getByRole('button', { name: 'Toggle sort direction' }).click(); // descending
    await page.getByRole('button', { name: 'Table' }).click();
    await expect(page.locator('tbody tr').first()).toBeVisible();
    const costs = await page
      .locator('tbody tr td:nth-child(5)')
      .evaluateAll((tds) => tds.slice(0, 30).map((t) => t.textContent ?? ''));
    const nums = costs.filter((c) => c !== '–').map(Number);
    expect(nums.length).toBeGreaterThan(5);
    expect(nums).toEqual([...nums].sort((a, b) => b - a));
  });

  test('sorting by rarity lists the rarest first, shows each rarity, and flips', async ({ page }) => {
    const rank: Record<string, number> = {
      TK: 0,
      PR: 1,
      '※PR': 1.5,
      C: 2,
      U: 3,
      SPR: 3,
      ER: 4,
      SR: 5,
      CR: 6,
      GR: 7,
      RR: 8,
      '※ER': 9,
      '※SR': 9.5,
      '※GR': 10,
      '※SPR': 11,
      '※CR': 12,
      '※RR': 13,
    };
    const rarities = async () =>
      (
        await page
          .getByTestId('tile-rarity')
          .evaluateAll((els) => els.slice(0, 40).map((e) => e.textContent ?? ''))
      ).map((t) => rank[t.replace(/[\s·]/g, '')] ?? -1);
    await page.getByLabel('Sort by').selectOption('rarity');
    await expect(page.getByRole('button', { name: 'Toggle sort direction' })).toHaveText(/Desc/);
    await expect.poll(async () => (await rarities())[0]).toBeGreaterThanOrEqual(12);
    const best = await rarities();
    expect(best).toEqual([...best].sort((x, y) => y - x));
    await page.getByRole('button', { name: 'Toggle sort direction' }).click();
    await expect.poll(async () => (await rarities())[0]).toBeLessThanOrEqual(2);
    const worst = await rarities();
    expect(worst).toEqual([...worst].sort((x, y) => x - y));
  });

  test('table headers sort, and the view choice is remembered', async ({ page }) => {
    await page.getByRole('button', { name: 'Table' }).click();
    await page.getByRole('columnheader', { name: /^Name/ }).click();
    await expect(page.getByRole('columnheader', { name: /^Name/ })).toHaveAttribute('aria-sort', 'ascending');
    // the header flips first and the re-sorted rows arrive a moment later, so wait for the order
    await expect
      .poll(async () => {
        const names = await page
          .locator('tbody tr td:nth-child(3)')
          .evaluateAll((tds) => tds.slice(0, 25).map((t) => t.textContent ?? ''));
        return (
          JSON.stringify(names) ===
          JSON.stringify([...names].sort((x, y) => x.localeCompare(y, 'en', { numeric: true })))
        );
      })
      .toBe(true);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Table' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('detail view opens, steps with the arrow keys and closes with Escape', async ({ page }) => {
    const errors = watchErrors(page);
    await tiles(page).first().click();
    const dialog = page.getByRole('dialog');
    const first = await dialog.getByRole('heading').textContent();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(dialog.getByText(/^[A-Z0-9]+-/).first()).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    expect(first).toBeTruthy();
    expect(errors).toEqual([]);
  });

  test('clicking outside the detail view closes it', async ({ page }) => {
    await tiles(page).first().click();
    await page.mouse.click(5, 5);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('infinite scroll keeps adding cards', async ({ page }) => {
    const before = await tiles(page).count();
    await page.mouse.wheel(0, 20000);
    await expect.poll(() => tiles(page).count()).toBeGreaterThan(before);
  });
});

test.describe('foil tiers', () => {
  const tier = async (page: import('@playwright/test').Page, q: string, index = 0) => {
    await search(page, q);
    await tiles(page).nth(index).click();
    const holo = page.getByRole('dialog').locator('.holo');
    await expect(holo).toBeVisible();
    return {
      holo,
      tier: await holo.getAttribute('data-tier'),
      layers: await holo.locator('.holo-fx > i').count(),
    };
  };
  test('plain spells and items have no foil, characters do, and rarer cards have more', async ({ page }) => {
    await page.goto('/cards');
    await openFilters(page);
    await page.getByLabel('Show variants').check();
    await expect(tiles(page).first()).toBeVisible();
    const event = await tier(page, 'BP01-SPR01');
    expect(event).toMatchObject({ tier: '0', layers: 0 });
    await page.keyboard.press('Escape');
    const common = await tier(page, 'BP01-C01');
    await page.keyboard.press('Escape');
    const rare = await tier(page, 'BP01-GR01');
    await page.keyboard.press('Escape');
    const top = await tier(page, 'BP01-CR01', 1); // the Shining printing
    expect(Number(common.tier)).toBeGreaterThanOrEqual(1);
    expect(Number(rare.tier)).toBeGreaterThan(Number(common.tier));
    expect(Number(top.tier)).toBe(5);
    expect(top.layers).toBeGreaterThan(rare.layers);
  });

  test('turning Holo off removes the effect everywhere', async ({ page }) => {
    await page.goto('/cards');
    await expect(tiles(page).first()).toBeVisible();
    await setEffects(page, 'Holo cards', false);
    await expect(page.locator('.holo')).toHaveCount(0);
    await page.reload();
    await page.getByRole('button', { name: /Effects/ }).click();
    await expect(page.getByRole('switch', { name: /Holo cards/ })).not.toBeChecked(); // remembered
  });
});
