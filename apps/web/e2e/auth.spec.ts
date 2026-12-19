import { expect, test } from '@playwright/test';
import { PASSWORD, freshUser, register, signOut, watchErrors } from './helpers';

test.describe('accounts', () => {
  test('the first account is the admin; sign out, wrong password, sign in', async ({ page }) => {
    test.skip(
      !!process.env.E2E_BASE_URL,
      'needs an empty database: the first account on a shared server is already taken',
    );
    const errors = watchErrors(page);
    await register(page, 'first-admin');
    await expect(page.getByText('first-admin')).toBeVisible();
    await signOut(page);
    await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Collection' })).toHaveCount(0); // hidden when signed out

    await page.goto('/login');
    await page.getByLabel('Username').fill('first-admin');
    await page.getByLabel('Password').fill('not the password');
    await page.getByRole('button', { name: 'Sign in' }).last().click();
    await expect(page.getByRole('alert')).toContainText('not right');

    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).last().click();
    await expect(page).toHaveURL(/\/cards$/);
    const me = await page.request.get('/api/auth/me');
    expect((await me.json()).user).toMatchObject({ username: 'first-admin', isAdmin: true });
    expect(errors).toEqual([]);
  });

  test('registration shows clear errors, and later accounts are not admins', async ({ page }) => {
    const taken = await freshUser(page, 'dup'); // an account that exists already (and signs us in)
    await signOut(page);
    await page.goto('/login');
    await page.getByRole('tab', { name: 'Create account' }).click();
    await page.getByLabel('Username').fill(taken);
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Create account' }).last().click();
    await expect(page.getByRole('alert')).toContainText('taken');

    await page.getByLabel('Username').fill(`${taken}-b`);
    await page.getByRole('button', { name: 'Create account' }).last().click();
    await expect(page).toHaveURL(/\/cards$/);
    expect((await (await page.request.get('/api/auth/me')).json()).user.isAdmin).toBe(false);
  });

  test('the session survives a reload', async ({ page }) => {
    await register(page, 'sticky-user');
    await page.reload();
    await expect(page.getByText('sticky-user')).toBeVisible();
  });

  test('pages that need an account send you to sign in and then back', async ({ page }) => {
    const name = await freshUser(page, 'back');
    await signOut(page);
    await page.goto('/collection');
    await expect(page).toHaveURL(/\/login$/);
    await page.getByLabel('Username').fill(name);
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).last().click();
    await expect(page).toHaveURL(/\/collection$/);
    await expect(page.getByRole('heading', { name: 'My collection' })).toBeVisible();
  });
});
