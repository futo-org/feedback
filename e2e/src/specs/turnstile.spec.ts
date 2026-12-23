import type { Page, Route } from '@playwright/test';
import { Constants } from '../constants.js';
import { expect, test } from '../fixtures.js';

const { ScriptUrl } = Constants.Turnstile;

const stallScript = async (page: Page) => {
  const { promise, resolve } = Promise.withResolvers<Route>();
  await page.route(ScriptUrl, resolve);
  return { getRoute: () => promise };
};

for (const [device, viewport] of Object.entries(Constants.Viewport)) {
  test.describe(`spam check on ${device.toLowerCase()}`, () => {
    test.use({ viewport });

    test('says why the report cannot be sent yet while it loads', async ({ app, page }) => {
      const stalled = await stallScript(page);
      await app.form.visit();

      await expect(app.form.spamCheck).toHaveText('Waiting for the spam check. You can send once it passes.');
      await expect(app.form.send).toBeDisabled();
      await expect(app.form.retry).toBeHidden();

      const route = await stalled.getRoute();
      await route.continue();
      await expect(app.form.send).toBeEnabled({ timeout: Constants.Timeout.Turnstile });
      await expect(app.form.spamCheck).toHaveCount(0);
    });

    test('says when it cannot load and tries again', async ({ app, page }) => {
      await page.route(ScriptUrl, (route) => route.abort());
      await app.form.visit();

      await expect(app.form.spamCheck).toContainText('The spam check could not load.');
      await expect(app.form.send).toBeDisabled();

      await page.unroute(ScriptUrl);
      await app.form.retry.click();
      await expect(app.form.send).toBeEnabled({ timeout: Constants.Timeout.Turnstile });
      await expect(app.form.spamCheck).toHaveCount(0);
      await expect(app.form.retry).toBeHidden();
    });
  });
}

test('a spam check that never answers can be tried again', async ({ app, page }) => {
  await page.clock.install();
  await stallScript(page);
  await app.form.visit();
  await expect(app.form.spamCheck).toContainText('Waiting for the spam check.');

  await page.clock.fastForward(Constants.Timeout.TurnstileLoad);
  await expect(app.form.spamCheck).toContainText('The spam check could not load.');

  await page.unroute(ScriptUrl);
  await app.form.retry.click();
  await expect(app.form.send).toBeEnabled({ timeout: Constants.Timeout.Turnstile });
});
