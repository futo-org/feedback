import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures.js';

type Restored = { isRestored: boolean; isReportShown: boolean };

test.use({ launchOptions: { channel: 'chromium', ignoreDefaultArgs: ['--disable-back-forward-cache'] } });

const watchRestore = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    addEventListener('pageshow', ({ persisted }) => {
      const isReportShown = document.querySelector('h1')?.checkVisibility();
      console.log(JSON.stringify({ isRestored: persisted, isReportShown }));
    });
  });

const goBack = async (page: Page): Promise<Restored> => {
  const restored = page.waitForEvent('console', (message) => message.type() === 'log');
  await page.goBack({ waitUntil: 'commit' });
  const message = await restored;
  return JSON.parse(message.text());
};

test('Back after sign-out shows no report and asks to sign in', async ({ admin, data, page }) => {
  const { id } = await data.createReport();
  await admin.detail.open(id);
  await watchRestore(page);
  await admin.signIn.signOut();
  await expect(admin.form.send).toBeVisible();

  expect(await goBack(page)).toEqual({ isRestored: true, isReportShown: false });
  await expect(admin.signIn.heading).toBeVisible();
});

test('Back to a report while signed in shows it again', async ({ admin, data, page }) => {
  const { id, title } = await data.createReport();
  await admin.detail.open(id);
  await watchRestore(page);
  await page.goto('/');
  await expect(admin.form.send).toBeVisible();

  expect(await goBack(page)).toMatchObject({ isRestored: true });
  await expect(admin.detail.heading(title)).toBeVisible();
});
