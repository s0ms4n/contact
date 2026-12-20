import { expect, test } from '@playwright/test';
import { PASSWORD, freshUser, signOut } from './helpers';

const signIn = async (page: import('@playwright/test').Page, name: string, pw: string) => {
  await page.goto('/login');
  await page.getByLabel('Username').fill(name);
  await page.getByLabel('Password').fill(pw);
  await page.getByRole('button', { name: 'Sign in' }).last().click();
};

test.describe('forgotten passwords', () => {
  test.skip(
    !!process.env.E2E_BASE_URL,
    'needs the first-admin account the auth spec creates on an empty database',
  );

  test('an administrator resets it; the person signs in with the temporary one and must choose a new one', async ({
    browser,
  }) => {
    const victimCtx = await browser.newContext();
    const adminCtx = await browser.newContext();
    const [v, a] = [await victimCtx.newPage(), await adminCtx.newPage()];

    const name = await freshUser(v, 'forgot');
    await signOut(v);

    // not an administrator: no Accounts link, and the page is closed to them
    await expect(v.getByRole('link', { name: 'Accounts' })).toHaveCount(0);

    await signIn(a, 'first-admin', PASSWORD);
    await expect(a).toHaveURL(/\/cards$/);
    await a.getByRole('link', { name: 'Accounts' }).click();
    await a.getByLabel('Search accounts').fill(name);
    await expect(a.getByTestId('account')).toHaveCount(1);
    await a.getByRole('button', { name: `Reset password for ${name}` }).click();
    await a.getByRole('dialog').getByRole('button', { name: 'Reset password' }).click();
    const temp = (await a.getByTestId('temp-password').textContent())!.trim();
    expect(temp).toMatch(/^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$/);
    await a.getByRole('button', { name: 'Done' }).click();
    await expect(a.getByTestId('account')).toContainText('waiting to choose a new password');

    // the old password is dead
    await signIn(v, name, PASSWORD);
    await expect(v.getByRole('alert')).toContainText('not right');

    // the temporary one gets in, but only to the "choose a new password" page
    await v.getByLabel('Password').fill(temp);
    await v.getByRole('button', { name: 'Sign in' }).last().click();
    await expect(v.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();
    await expect(v.getByRole('link', { name: 'Cards' })).toHaveCount(0); // no way into the app yet
    await v.goto('/collection');
    await expect(v.getByRole('heading', { name: 'Choose a new password' })).toBeVisible(); // not even by URL

    await v.getByLabel('Temporary password').fill(temp);
    await v.getByLabel('New password', { exact: true }).fill('a-brand-new-pass');
    await v.getByLabel('New password again').fill('a-different-one');
    await v.getByRole('button', { name: 'Change password' }).click();
    await expect(v.getByRole('alert')).toContainText('not the same');
    await v.getByLabel('New password again').fill('a-brand-new-pass');
    await v.getByRole('button', { name: 'Change password' }).click();

    await expect(v.getByRole('link', { name: 'Collection' })).toBeVisible(); // the app is open now
    await v.goto('/collection');
    await expect(v.getByRole('heading', { name: 'My collection' })).toBeVisible();

    // and from now on only the new password works
    await signOut(v);
    await signIn(v, name, temp);
    await expect(v.getByRole('alert')).toContainText('not right');
    await v.getByLabel('Password').fill('a-brand-new-pass');
    await v.getByRole('button', { name: 'Sign in' }).last().click();
    await expect(v).toHaveURL(/\/(cards|collection)$/);
    await expect(v.getByRole('link', { name: 'Collection' })).toBeVisible();
    await expect(v.getByRole('heading', { name: 'Choose a new password' })).toHaveCount(0);
    await victimCtx.close();
    await adminCtx.close();
  });

  test('the Accounts page is closed to everyone else', async ({ page }) => {
    await freshUser(page, 'plain');
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/cards$/);
    expect((await page.request.get('/api/admin/users')).status()).toBe(403);
  });

  test('you can change your own password in Settings', async ({ page }) => {
    const name = await freshUser(page, 'selfpw');
    await page.goto('/settings');
    await page.getByLabel('Current password').fill(PASSWORD);
    await page.getByLabel('New password', { exact: true }).fill('my-second-password');
    await page.getByLabel('New password again').fill('my-second-password');
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByRole('status')).toContainText('Password changed');
    await signOut(page);
    await signIn(page, name, PASSWORD);
    await expect(page.getByRole('alert')).toContainText('not right');
    await page.getByLabel('Password').fill('my-second-password');
    await page.getByRole('button', { name: 'Sign in' }).last().click();
    await expect(page).toHaveURL(/\/cards$/);
  });
});

test.describe('shared collections need no account', () => {
  test('a public collection opens by its link for a signed-out visitor; a private one does not', async ({
    browser,
  }) => {
    const ownerCtx = await browser.newContext();
    const visitorCtx = await browser.newContext();
    const [o, g] = [await ownerCtx.newPage(), await visitorCtx.newPage()];
    const name = await freshUser(o, 'sharer');
    await o.request.put('/api/collection/BP01-C01', { data: { qty: 2 } });

    await g.goto(`/collection/${name}`);
    await expect(g).toHaveURL(new RegExp(`/collection/${name}$`)); // not sent to the sign-in page
    await expect(g.getByRole('heading', { name: new RegExp(`${name}.s collection`) })).toBeVisible();
    await expect(g.getByRole('link', { name: 'Sign in' })).toBeVisible();
    await expect(g.locator('div.group > button').first()).toContainText(''); // cards are listed
    await expect(g.getByText('×2')).toBeVisible();

    await o.request.put('/api/me/settings', { data: { visibility: 'private' } });
    await g.reload();
    await expect(g.getByText(/no public collection/)).toBeVisible();

    // your own collection page is still for signed-in people only
    await g.goto('/collection');
    await expect(g).toHaveURL(/\/login/);
    await ownerCtx.close();
    await visitorCtx.close();
  });
});
