import { expect, test } from '../fixtures.js';

test('a visitor to the admin pages signs in, lands on the projects and signs out', async ({ app, page }) => {
  await page.goto('/admin');
  await expect(app.signIn.heading).toBeVisible();

  await app.signIn.asAdmin();
  await expect(page).toHaveURL('/admin');
  await expect(app.projects.card('Immich')).toBeVisible();

  await app.signIn.signOut();
  await expect(app.form.send).toBeVisible();
  await expect(page).toHaveURL('/');

  await page.goto('/admin');
  await expect(app.signIn.heading).toBeVisible();
});

test('staff without the role are refused and can sign in with another account', async ({ app, page }) => {
  await page.goto('/admin');
  await app.signIn.asStaffWithoutRole();
  await expect(page).toHaveURL('/sign-in-failed?reason=no-access');
  await expect(app.signInFailed.noAccess).toBeVisible();

  await app.signInFailed.anotherAccount.click();
  await expect(app.signIn.heading).toBeVisible();
  await expect(page).toHaveURL(({ searchParams }) => searchParams.get('prompt') === 'select_account');

  await app.signIn.asAdmin();
  await expect(app.projects.card('Immich')).toBeVisible();
});

test('a callback without its state cookie is expired and can be tried again', async ({ app, page }) => {
  await page.goto('/v1/auth/callback?code=code-1&state=state-1');
  await expect(page).toHaveURL('/sign-in-failed?reason=expired');
  await expect(app.signInFailed.expired).toBeVisible();

  await app.signInFailed.tryAgain.click();
  await expect(app.signIn.heading).toBeVisible();

  await app.signIn.asAdmin();
  await expect(app.projects.card('Immich')).toBeVisible();
});
