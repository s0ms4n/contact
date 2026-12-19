import { expect, type Page } from '@playwright/test';

export const PASSWORD = 'correct-horse-battery';

/** Fails a test if the page throws or logs a console error (a quiet way to catch broken renders). */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    // art for cards that are not cached yet answers 404 on purpose; that is not an app error
    if (m.type() === 'error' && !/404|Failed to load resource/.test(m.text()))
      errors.push(`console: ${m.text()}`);
  });
  return errors;
}

export async function register(page: Page, username: string, password = PASSWORD) {
  await page.goto('/login');
  await page.getByRole('tab', { name: 'Create account' }).click();
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).last().click();
  await expect(page).toHaveURL(/\/cards$/);
}

export const tiles = (page: Page) => page.locator('div.group > button');
export const countText = (page: Page) =>
  page
    .locator('[aria-live=polite]')
    .filter({ hasText: /cards?$/ })
    .first();
export async function count(page: Page): Promise<number> {
  const t = (await countText(page).textContent()) ?? '';
  return Number(t.replace(/[^\d]/g, ''));
}
export const search = async (page: Page, q: string) => {
  await page.getByLabel('Search cards').fill(q);
  await page.waitForTimeout(250); // the list re-filters on a deferred value
};

/** The filter panel is collapsed by default; open it (and leave it open) before using its controls. */
export async function openFilters(page: Page) {
  const b = page.getByRole('button', { name: /^Filters/ });
  if ((await b.getAttribute('aria-expanded')) !== 'true') await b.click();
}
export async function setEffects(page: Page, label: 'Holo cards' | 'Motion background', on: boolean) {
  await page.getByRole('button', { name: /Effects/ }).click();
  await page.getByRole('switch', { name: new RegExp(label) }).setChecked(on, { force: true });
  await page.keyboard.press('Escape');
}

let seq = 0;
/** Registers a brand-new user with a unique name, so a test never depends on another test's data. */
export async function freshUser(page: Page, prefix: string) {
  const name = `${prefix}-${Date.now().toString(36)}${seq++}`;
  await register(page, name);
  return name;
}

export async function signOut(page: Page) {
  await page
    .locator('header')
    .getByRole('button')
    .filter({ hasText: /^[A-Za-z0-9_-]/ })
    .last()
    .click();
  await page.getByRole('button', { name: 'Sign out' }).click();
}
