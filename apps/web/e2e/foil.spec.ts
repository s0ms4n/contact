import { expect, test, type Page } from '@playwright/test';
import { openFilters, search, tiles } from './helpers';

/**
 * Foil must never make a card's words hard to read. For each tier we render the card with the foil layers on and off
 * (same pointer position, tilt frozen) and compare the text area. The foil is masked to the illustration, so the
 * difference there should be tiny. (The test server has no art, so only the text area is measured.)
 */
const CASES: [string, string, number][] = [
  ['tier 1', 'BP01-C01', 0],
  ['tier 2', 'BP01-SR01', 0],
  ['tier 3', 'BP01-GR01', 0],
  ['tier 4', 'BP01-CR01', 0],
  ['tier 5', 'BP01-CR01', 1],
];
const POINTS: [number, number][] = [
  [0.7, 0.35],
  [0.25, 0.85],
  [0.5, 0.6],
];

async function textAreaDifference(page: Page, on: string, off: string) {
  return page.evaluate(
    async ([a, b]) => {
      const load = (s: string) =>
        new Promise<HTMLImageElement>((r) => {
          const i = new Image();
          i.onload = () => r(i);
          i.src = s;
        });
      const [A, B] = await Promise.all([load(a!), load(b!)]);
      const c = document.createElement('canvas');
      c.width = A.width;
      c.height = A.height;
      const x = c.getContext('2d', { willReadFrequently: true })!;
      const read = (img: HTMLImageElement) => {
        x.clearRect(0, 0, c.width, c.height);
        x.drawImage(img, 0, 0);
        return x.getImageData(0, 0, c.width, c.height).data;
      };
      const da = read(A);
      const db = read(B);
      const d: number[] = [];
      for (let y = Math.floor(0.7 * c.height); y < 0.96 * c.height; y++)
        for (let xx = Math.floor(0.06 * c.width); xx < 0.94 * c.width; xx++) {
          const i = (y * c.width + xx) * 4;
          d.push(
            (Math.abs(da[i]! - db[i]!) +
              Math.abs(da[i + 1]! - db[i + 1]!) +
              Math.abs(da[i + 2]! - db[i + 2]!)) /
              3,
          );
        }
      d.sort((m, n) => m - n);
      return { mean: d.reduce((s, v) => s + v, 0) / d.length, p95: d[Math.floor(d.length * 0.95)]! };
    },
    ['data:image/png;base64,' + on, 'data:image/png;base64,' + off],
  );
}

test.describe('foil legibility', () => {
  for (const [label, q, idx] of CASES) {
    test(`${label}: the text area stays clear`, async ({ page }) => {
      await page.goto('/cards');
      await openFilters(page);
      await page.getByLabel('Show variants').check();
      await page.addStyleTag({
        content:
          '.holo{transform:none!important;transition:none!important} .holo-fx>*{transition:none!important} .holo::after{animation:none!important}',
      });
      await search(page, q);
      await tiles(page).nth(idx).click();
      const card = page.getByRole('dialog').locator('.holo');
      await expect(card).toBeVisible();
      await page.waitForTimeout(500);
      const box = (await card.boundingBox())!;
      const clip = { x: box.x, y: box.y, width: box.width, height: box.height };
      for (const [fx, fy] of POINTS) {
        await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.1);
        await page.mouse.move(box.x + box.width * fx, box.y + box.height * fy, { steps: 4 });
        await page.waitForTimeout(400);
        const on = (await page.screenshot({ clip })).toString('base64');
        await page.evaluate(() =>
          document.querySelectorAll<HTMLElement>('.holo-fx').forEach((e) => (e.style.display = 'none')),
        );
        await page.waitForTimeout(80);
        const off = (await page.screenshot({ clip })).toString('base64');
        await page.evaluate(() =>
          document.querySelectorAll<HTMLElement>('.holo-fx').forEach((e) => (e.style.display = '')),
        );
        const diff = await textAreaDifference(page, on, off);
        // The foil covers the whole card but is soft over the words. Worst case (pointer resting on the text) is a mean
        // shift of about 11 out of 255 (4%) with the 95th percentile near 19; these limits catch a stronger effect.
        expect(diff.mean, `${label} at ${fx},${fy}`).toBeLessThan(13);
        expect(diff.p95, `${label} at ${fx},${fy}`).toBeLessThan(22);
      }
    });
  }
});
