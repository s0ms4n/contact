import { expect, test } from '@playwright/test';
import { makePng, newPlayer, startAndKeep } from './helpers';

const PNG = makePng(40, 56);

test.describe('table look', () => {
  test('settings: choose, change and remove a picture', async ({ browser }) => {
    const p = await newPlayer(browser, 'look');
    await p.page.goto('/settings');
    const sleeve = p.page.getByRole('region', { name: 'Deck sleeve' });
    await expect(sleeve).toContainText('Not set');
    await sleeve
      .getByLabel('Deck sleeve file')
      .setInputFiles({ name: 'back.png', mimeType: 'image/png', buffer: PNG });
    await expect(sleeve.getByTestId('preview-sleeve')).toBeVisible();
    await expect(sleeve.getByRole('button', { name: 'Change picture…' })).toBeVisible();
    // the same picture is there after a reload (it lives on the server, not in this browser)
    await p.page.reload();
    await expect(p.page.getByTestId('preview-sleeve')).toBeVisible();
    await sleeve.getByRole('button', { name: 'Remove' }).click();
    await expect(sleeve).toContainText('Not set');
    await p.context.close();
  });

  test('a file that is not a picture is refused with a clear message', async ({ browser }) => {
    const p = await newPlayer(browser, 'look');
    await p.page.goto('/settings');
    const mat = p.page.getByRole('region', { name: 'Play mat' });
    await mat
      .getByLabel('Play mat file')
      .setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
    await expect(mat.getByRole('alert')).toContainText('PNG, JPEG or WebP');
    await expect(mat).toContainText('Not set');
    // a disguised file (claims to be a PNG, is not) fails to decode in the browser
    await mat
      .getByLabel('Play mat file')
      .setInputFiles({ name: 'fake.png', mimeType: 'image/png', buffer: Buffer.from('<svg/>') });
    await expect(mat.getByRole('alert')).toContainText('could not be read');
    await p.context.close();
  });

  test('your opponent sees your mat and sleeve at the table', async ({ browser }) => {
    // set a look for the player who will be seated first (the host), before the game starts
    const g = await startAndKeep(browser);
    await g.host.page.goto('/settings'); // leaving the table page does not leave the game
    await g.host.page
      .getByLabel('Deck sleeve file')
      .setInputFiles({ name: 'back.png', mimeType: 'image/png', buffer: PNG });
    await expect(g.host.page.getByTestId('preview-sleeve')).toBeVisible();
    await g.host.page
      .getByLabel('Play mat file')
      .setInputFiles({ name: 'mat.png', mimeType: 'image/png', buffer: PNG });
    await expect(g.host.page.getByTestId('preview-mat')).toBeVisible();

    // the guest reloads the table: the host's mat is behind the host's half, on the guest's top half
    await g.guest.page.reload();
    await expect(g.guest.page.getByTestId('mat-opp')).toBeVisible();
    await expect(g.guest.page.getByTestId('mat-me')).toHaveCount(0); // the guest has set none
    // the host's hand backs wear the sleeve
    await expect(g.guest.page.getByTestId('opp-hand').locator('img').first()).toBeVisible();
    await g.host.page.goto('/table');
    await expect(g.host.page.getByTestId('mat-me')).toBeVisible();
    await g.close();
  });
});
