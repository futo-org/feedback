import { Constants } from '../constants.js';
import { expect, test } from '../fixtures.js';

for (const [device, viewport] of Object.entries(Constants.Viewport)) {
  test.describe(`settings on ${device.toLowerCase()}`, () => {
    test.use({ viewport });

    test('staff opens settings from the menu and sees who they are', async ({ admin, page }) => {
      await admin.projects.open();

      await admin.settings.openFromMenu();

      await expect(page).toHaveURL('/admin/settings');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(admin.settings.value('Profile', 'Name')).toHaveText('Avery Admin');
      await expect(admin.settings.value('Profile', 'Email')).toHaveText('admin@futo.org');
      await expect(admin.settings.value('Profile', 'Role')).toHaveText('Admin');
      expect(await admin.getContentWidth()).toBe(viewport.width);
    });
  });
}

test('the chosen theme stays after a reload', async ({ admin, page }) => {
  await admin.settings.open();
  await expect(admin.settings.theme).toHaveText('System');

  await admin.settings.chooseTheme('Dark');
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.reload();

  await expect(admin.settings.theme).toHaveText('Dark');
  await expect(page.locator('html')).toHaveClass(/dark/);
});

test('about shows the version, commit and build time', async ({ admin }) => {
  await admin.settings.open();

  await expect(admin.settings.value('About', 'Version')).toHaveText(/^\d+\.\d+\.\d+$/);
  await expect(admin.settings.value('About', 'Commit').getByRole('link')).toHaveAttribute(
    'href',
    /^https:\/\/github\.com\/futo-org\/feedback\/commit\/[\da-f]{40}$/,
  );
  await expect(admin.settings.value('About', 'Built')).not.toBeEmpty();
});

test('the header leads to the projects and leaves the theme to settings', async ({ admin, page }) => {
  await admin.settings.open();
  await expect(admin.settings.themeSwitch).toHaveCount(0);

  await page.getByRole('link', { name: 'Feedback', exact: true }).click();
  await expect(page).toHaveURL('/admin');

  await admin.form.visit();
  await expect(admin.settings.themeSwitch).toBeVisible();
});
