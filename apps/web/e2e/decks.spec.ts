import { expect, test, type Page } from '@playwright/test';
import { freshUser, search, tiles, watchErrors } from './helpers';

const tile = (page: Page, n: number) => page.locator('div.group').nth(n);

async function newDeck(page: Page) {
  await page.goto('/decks');
  await page
    .getByRole('button', { name: /New deck|Build your first deck/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/decks\/[0-9a-f-]{36}$/);
  await expect(tiles(page).first()).toBeVisible();
}

/** A legal deck as pasted text, built from the live card list so the test does not depend on specific cards. */
async function legalDeckText(page: Page) {
  const r = await page.request.get('/api/cards?limit=500&offset=0');
  const total = (await r.json()).total as number;
  const all: any[] = [];
  for (let o = 0; o < total; o += 500)
    all.push(...(await (await page.request.get(`/api/cards?limit=500&offset=${o}`)).json()).cards);
  const ok = all.filter((c) => c.status === 'released' && !c.variant);
  const pick = (type: string, size: number, perCard = 4) => {
    const out: string[] = [];
    const seen = new Map<string, number>();
    for (const c of ok.filter((x) => x.type === type)) {
      const k = seen.get(c.copyKey) ?? 0;
      if (k >= perCard || out.length >= size) continue;
      seen.set(c.copyKey, k + 1);
      out.push(c.number);
    }
    return out;
  };
  const main = [...pick('character', 40), ...pick('event', 10)];
  while (main.length < 50) main.push(...pick('item', 50 - main.length));
  const stories = ok.filter((c) => c.type === 'story');
  const title = stories[0].storyTitle;
  const four = [1, 2, 3, 4].map(
    (st) => stories.find((c) => c.storyTitle === title && c.stage === st)!.number,
  );
  const mc = ok.find((c) => c.type === 'main_character').number;
  const lines = (nums: string[]) => {
    const m = new Map<string, number>();
    nums.forEach((n) => m.set(n, (m.get(n) ?? 0) + 1));
    return [...m].map(([n, k]) => `${k} ${n}`).join('\n');
  };
  return `# Legal test deck\n\nMain Character\n1 ${mc}\n\nMain Deck\n${lines(main.slice(0, 50))}\n\nScene Deck\n${lines(pick('scene', 15))}\n\nStory Deck\n${lines(four)}\n`;
}

test.describe('deck builder', () => {
  test('create a deck, add cards, see counts, and keep them after a reload', async ({ page }) => {
    const errors = watchErrors(page);
    await freshUser(page, 'deck');
    await newDeck(page);
    await page.getByLabel('Deck name').fill('Friendship Rush');
    await page.getByRole('button', { name: 'Main Deck', exact: true }).click(); // zone preset
    await tile(page, 0).getByRole('button', { name: '+ Add' }).click();
    await expect(tile(page, 0).getByText('1 in deck')).toBeVisible();
    await tile(page, 0)
      .getByRole('button', { name: /^Add one/ })
      .click();
    await expect(tile(page, 0).getByText('2 in deck')).toBeVisible();
    const aside = page.locator('aside[aria-label=Deck]');
    await expect(aside.getByRole('region', { name: 'Main Deck' })).toContainText('2/50');
    await expect(aside.getByText(/\d+ things? to fix/)).toBeVisible();

    // reload at once, inside the autosave delay: nothing may be lost
    await page.reload();
    await expect(page.getByLabel('Deck name')).toHaveValue('Friendship Rush');
    await expect(aside.getByRole('region', { name: 'Main Deck' })).toContainText('2/50');
    expect(errors).toEqual([]);
  });

  test('the fifth copy is refused, and removing lets you add again', async ({ page }) => {
    await freshUser(page, 'deck');
    await newDeck(page);
    await page.getByRole('button', { name: 'Main Deck', exact: true }).click();
    await tile(page, 0).getByRole('button', { name: '+ Add' }).click();
    for (let i = 0; i < 3; i++)
      await tile(page, 0)
        .getByRole('button', { name: /^Add one/ })
        .click();
    await expect(tile(page, 0).getByText('4 in deck')).toBeVisible();
    const plus = tile(page, 0).getByRole('button', { name: /^Add one/ });
    await expect(plus).toBeDisabled();
    await expect(tile(page, 0).locator('[title*="At most 4"]')).toHaveCount(1);
    await tile(page, 0)
      .getByRole('button', { name: /^Remove one/ })
      .click();
    await expect(plus).toBeEnabled();
  });

  test('a Main Character replaces the previous one; scenes and stories go to their own zones', async ({
    page,
  }) => {
    await freshUser(page, 'deck');
    await newDeck(page);
    const aside = page.locator('aside[aria-label=Deck]');
    await page.getByRole('button', { name: 'Main Character', exact: true }).click();
    await tile(page, 0).getByRole('button', { name: 'Set as Main Character' }).click();
    await expect(aside.getByRole('region', { name: 'Main Character' })).toContainText('1/1');
    await tile(page, 1).getByRole('button', { name: 'Set as Main Character' }).click();
    await expect(aside.getByRole('region', { name: 'Main Character' })).toContainText('1/1');
    await expect(tile(page, 0).getByText('✓ Main Character')).toHaveCount(0);
    await expect(tile(page, 1).getByText('✓ Main Character')).toBeVisible();

    await page
      .getByRole('button', { name: 'Scenes', exact: true })
      .or(page.getByRole('button', { name: 'Scene Deck', exact: true }))
      .click();
    await tile(page, 0).getByRole('button', { name: '+ Add' }).click();
    await expect(aside.getByRole('region', { name: 'Scene Deck' })).toContainText('1/15');
    await page.getByRole('button', { name: 'Story Deck', exact: true }).click();
    await tile(page, 0).getByRole('button', { name: '+ Add' }).click();
    await expect(aside.getByRole('region', { name: 'Story Deck' })).toContainText('1/4');
  });

  test('importing a full list gives a deck that is ready to play, and it shows on the decks page', async ({
    page,
  }) => {
    await freshUser(page, 'deck');
    const text = await legalDeckText(page);
    await page.goto('/decks');
    await page.getByRole('button', { name: 'Import list…' }).click();
    const dlg = page.getByRole('dialog', { name: 'Import a deck list' });
    await dlg.getByLabel('Deck list').fill(text);
    await expect(dlg.getByText(/^120 cards found|^\d+ cards found/)).toBeVisible();
    await dlg.getByRole('button', { name: 'Import', exact: true }).click();
    await expect(page).toHaveURL(/\/decks\/[0-9a-f-]{36}$/);
    await expect(page.getByLabel('Deck name')).toHaveValue('Legal test deck');
    await expect(page.locator('aside[aria-label=Deck]').getByText('Ready to play ✓')).toBeVisible();

    await page.getByRole('link', { name: 'Back to my decks' }).click();
    await expect(page.getByText('Ready to play')).toBeVisible();
    await expect(page.getByText('50/50 · 15/15 · 4/4')).toBeVisible();
  });

  test('shows a reminder for cards you do not own, without blocking anything', async ({ page }) => {
    await freshUser(page, 'deck');
    await newDeck(page);
    await page.getByRole('button', { name: 'Main Deck', exact: true }).click();
    await tile(page, 0).getByRole('button', { name: '+ Add' }).click();
    const reminder = page.locator('aside[aria-label=Deck] details');
    await expect(reminder).toContainText('1 cards not in your collection');
    // owning it makes the reminder go away
    const num = (await tile(page, 0).locator('span.truncate').textContent())!.split(' ')[0]!;
    await page.request.put(`/api/collection/${num}`, { data: { qty: 1, foilQty: 0 } });
    await page.reload();
    await expect(page.locator('aside[aria-label=Deck] details')).toHaveCount(0);
  });

  test('duplicate and delete from the decks page', async ({ page }) => {
    await freshUser(page, 'deck');
    await newDeck(page);
    await page.getByLabel('Deck name').fill('Original');
    await expect(page.locator('aside[aria-label=Deck]').getByText('Saved')).toBeVisible();
    await page.getByRole('link', { name: 'Back to my decks' }).click();
    await page.getByRole('button', { name: 'Duplicate' }).click();
    await expect(page.getByRole('link', { name: 'Original (copy)', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Delete' }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete deck' }).click();
    await expect(page.getByRole('link', { name: /^Original/ })).toHaveCount(1);
    await page.reload();
    await expect(page.getByRole('link', { name: /^Original/ })).toHaveCount(1);
  });

  test('another player cannot open your deck', async ({ browser, page }) => {
    await freshUser(page, 'deck');
    await newDeck(page);
    const url = page.url();
    const ctx = await browser.newContext();
    const other = await ctx.newPage();
    await freshUser(other, 'intruder');
    await other.goto(url);
    await expect(other.getByText('That deck does not exist.')).toBeVisible();
    await ctx.close();
  });

  test('decks need an account', async ({ page }) => {
    await page.goto('/decks');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('copying the list shows the cards in text form', async ({ page }) => {
    await freshUser(page, 'deck');
    await newDeck(page);
    await page.getByLabel('Deck name').fill('Listy');
    await page.getByRole('button', { name: 'Main Deck', exact: true }).click();
    await search(page, 'twilight');
    await tile(page, 0).getByRole('button', { name: '+ Add' }).click();
    await page.getByRole('button', { name: 'Copy list' }).click();
    const text = await page.getByLabel('Deck list text').inputValue();
    expect(text).toContain('# Listy');
    expect(text).toContain('Main Deck');
    expect(text).toMatch(/1 BP01-\w+ Twilight Sparkle/);
  });
});
