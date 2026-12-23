import type { Page } from '@playwright/test';
import { newWord } from '../data.js';
import { expect, test } from '../fixtures.js';

const trackUpdates = (page: Page) => {
  const updates: unknown[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PATCH') {
      updates.push(request.postDataJSON());
    }
  });
  return updates;
};

test('a report is unread until staff opens it', async ({ admin, data, page }) => {
  const word = newWord();
  const opened = await data.createReport({ title: `Opened ${word}` });
  const waiting = await data.createReport({ title: `Waiting ${word}` });
  const updates = trackUpdates(page);
  await admin.list.open();
  await admin.list.searchFor(word);
  await expect(admin.list.unread(opened.title)).toBeVisible();
  await expect(admin.list.unread(waiting.title)).toBeVisible();

  await admin.list.report(opened.title).click();
  await expect(admin.detail.heading(opened.title)).toBeVisible();
  await admin.list.crumb('Immich').click();
  await expect(admin.list.unread(waiting.title)).toBeVisible();
  await expect(admin.list.unread(opened.title)).toHaveCount(0);

  await admin.list.report(opened.title).click();
  await expect(admin.detail.heading(opened.title)).toBeVisible();
  await admin.list.crumb('Immich').click();
  await expect(admin.list.reports).toHaveCount(2);
  expect(updates).toEqual([{ isRead: true }]);
});

test('a report still opens when it cannot be marked read', async ({ admin, data, page }) => {
  const { title } = await data.createReport();
  await page.route('**/v1/feedback/*', (route) =>
    route.request().method() === 'PATCH' ? route.abort() : route.continue(),
  );
  await admin.list.open();
  await admin.list.searchFor(title);

  const failed = page.waitForEvent('requestfailed', (request) => request.method() === 'PATCH');
  await admin.list.report(title).click();
  await failed;
  await expect(admin.detail.heading(title)).toBeVisible();

  await admin.list.crumb('Immich').click();
  await expect(admin.list.unread(title)).toBeVisible();
  expect(await page.getByText('Unable to update the report').count()).toBe(0);
});
