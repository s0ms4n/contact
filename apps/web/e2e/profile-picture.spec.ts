import { expect, test } from '@playwright/test';
import { makePng, newPlayer } from './helpers';

const ART = makePng(120, 168, [90, 140, 220]);

test.describe('profile picture and version', () => {
  test('settings shows which version the server is', async ({ browser }) => {
    const p = await newPlayer(browser, 'ver');
    await p.page.goto('/settings');
    await expect(p.page.getByTestId('server-version')).toHaveText(/^\d+\.\d+\.\d+/);
    await p.context.close();
  });

  test('pick a card from the art library, frame it, and it becomes your picture everywhere', async ({
    browser,
  }) => {
    const p = await newPlayer(browser, 'pic');
    // the art is downloaded from elsewhere in real use; here any card's art is a plain picture
    await p.page.route('**/api/art/**', (r) =>
      r.fulfill({ status: 200, contentType: 'image/png', body: ART }),
    );
    await p.page.goto('/settings');
    const section = p.page.getByRole('region', { name: 'Profile picture' });
    await expect(section.getByTestId('avatar-img')).toHaveCount(0); // the initial, until a picture is set
    await section.getByRole('button', { name: 'Choose from a card…' }).click();
    const picker = p.page.getByRole('dialog', { name: 'Choose a card' });
    await picker.getByLabel('Search cards').fill('twilight');
    const first = picker.getByTestId('card-picker-list').getByRole('button').first();
    await expect(first).toBeVisible();
    await first.click();
    // the cropper: pan and zoom, then save
    const crop = p.page.getByTestId('avatar-cropper');
    await expect(crop).toBeVisible();
    const win = crop.getByTestId('crop-window');
    await expect(win.locator('img')).toHaveCSS('visibility', 'visible');
    await crop.getByLabel('Zoom').fill('3');
    const box = (await win.boundingBox())!;
    await p.page.mouse.move(box.x + 140, box.y + 140);
    await p.page.mouse.down();
    await p.page.mouse.move(box.x + 110, box.y + 120, { steps: 4 });
    await p.page.mouse.up();
    await crop.getByRole('button', { name: 'Use as my picture' }).click();
    await expect(crop).toHaveCount(0);
    await expect(section.getByTestId('avatar-img')).toBeVisible();
    // it is in the top bar too, and survives a reload (it lives on the server)
    await expect(p.page.locator('header').getByTestId('avatar-img')).toBeVisible();
    await p.page.reload();
    await expect(p.page.locator('header').getByTestId('avatar-img')).toBeVisible();
    // the stored picture is a small square
    const dims = await section.getByTestId('avatar-img').evaluate((el: HTMLImageElement) => ({
      w: el.naturalWidth,
      h: el.naturalHeight,
    }));
    expect(dims).toEqual({ w: 256, h: 256 });
    await section.getByRole('button', { name: 'Remove' }).click();
    await expect(section.getByTestId('avatar-img')).toHaveCount(0);
    await p.context.close();
  });

  test('upload a picture of your own, frame it, and a broken file is reported', async ({ browser }) => {
    const p = await newPlayer(browser, 'own');
    await p.page.goto('/settings');
    const section = p.page.getByRole('region', { name: 'Profile picture' });
    await section
      .getByLabel('Profile picture file')
      .setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: makePng(300, 200, [200, 80, 90]) });
    const crop = p.page.getByTestId('avatar-cropper');
    await expect(crop.getByTestId('crop-window').locator('img')).toHaveCSS('visibility', 'visible');
    await crop.getByRole('button', { name: 'Use as my picture' }).click();
    await expect(section.getByTestId('avatar-img')).toBeVisible();

    // not a picture at all, and a file that only claims to be one
    await section
      .getByLabel('Profile picture file')
      .setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
    await expect(section.getByRole('alert')).toContainText('PNG, JPEG or WebP');
    await section
      .getByLabel('Profile picture file')
      .setInputFiles({ name: 'fake.png', mimeType: 'image/png', buffer: Buffer.from('<svg/>') });
    await expect(p.page.getByTestId('avatar-cropper').getByRole('alert')).toContainText(
      'could not be loaded',
    );
    await expect(
      p.page.getByTestId('avatar-cropper').getByRole('button', { name: 'Use as my picture' }),
    ).toBeDisabled();
    await p.page.getByRole('button', { name: 'Cancel' }).click();
    await p.context.close();
  });
});
