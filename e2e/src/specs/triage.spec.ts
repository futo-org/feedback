import { Constants } from '../constants.js';
import { expect, test } from '../fixtures.js';

for (const [device, viewport] of Object.entries(Constants.Viewport)) {
  test.describe(`triage on ${device.toLowerCase()}`, () => {
    test.use({ viewport });

    test('a report is resolved with a reason and a comment, then reopened', async ({ admin, data }) => {
      const { title } = await data.createReport();
      await admin.list.open();
      await admin.list.searchFor(title);
      await admin.list.report(title).click();
      await expect(admin.detail.heading(title)).toBeVisible();

      const link = 'https://github.com/immich-app/immich/pull/123';
      await admin.detail.resolve({ reason: 'Not planned', comment: `Covered by ${link}.` });
      await expect(admin.detail.badge('Closed · Not planned')).toBeVisible();
      await expect(admin.detail.comments).toHaveCount(1);
      await expect(admin.detail.comments).toContainText('Covered by immich-app/immich#123.');
      await expect(admin.detail.link('immich-app/immich#123')).toHaveAttribute('href', link);
      await expect(admin.detail.resolveButton()).toHaveCount(0);

      await admin.list.open();
      await admin.list.searchFor(title);
      await expect(admin.list.reports).toHaveCount(0);
      await admin.list.filter({ status: 'Closed' });
      await expect(admin.list.row(title)).toContainText('Not planned');

      await admin.list.report(title).click();
      await admin.detail.edit({ status: 'Open' });
      await expect(admin.detail.badge('Open')).toBeVisible();
      await expect(admin.detail.resolveButton()).toBeVisible();
      await expect(admin.detail.comments).toHaveCount(1);
    });

    test('a report opens as a new GitHub issue', async ({ admin, context, data }) => {
      const { id, title } = await data.createReport({ appVersion: '2.4.0', contactEmail: 'ann@example.com' });
      await context.route('https://github.com/**', (route) => route.fulfill({ body: 'GitHub' }));
      await admin.detail.open(id);

      const issue = await admin.detail.createGitHubIssue();

      const { origin, pathname, searchParams } = new URL(issue.url());
      expect(`${origin}${pathname}`).toBe('https://github.com/immich-app/immich/issues/new');
      expect(searchParams.get('title')).toBe(title);
      expect(searchParams.get('body')).toContain('- App version: 2.4.0');
      expect(searchParams.get('body')).toMatch(new RegExp(`- Feedback report: http://.+/admin/feedback/${id}$`));
      expect(searchParams.get('body')).not.toContain('ann@example.com');
    });

    test('a report is resolved without a reason or a comment', async ({ admin, data }) => {
      const { id } = await data.createReport();
      await admin.detail.open(id);

      await admin.detail.resolve();
      await expect(admin.detail.badge('Closed · Resolved')).toBeVisible();
      await expect(admin.detail.comments).toHaveCount(0);
    });

    test('a spam report is found by its reason', async ({ admin, data }) => {
      const { id, title } = await data.createReport();
      await admin.detail.open(id);

      await admin.detail.resolve({ reason: 'Spam' });
      await expect(admin.detail.badge('Closed · Spam')).toBeVisible();

      await admin.list.open();
      await admin.list.searchFor(title);
      await expect(admin.list.reports).toHaveCount(0);
      await admin.list.filter({ status: 'Closed', reason: 'Resolved' });
      await expect(admin.list.reports).toHaveCount(0);
      await admin.list.filter({ reason: 'Spam' });
      await expect(admin.list.report(title)).toBeVisible();
    });

    test('a report is deleted only after confirming', async ({ admin, data, page }) => {
      const { id, title } = await data.createReport();
      await admin.detail.open(id);

      await admin.detail.startDelete();
      await admin.detail.dialog.getByRole('button', { name: 'Cancel' }).click();
      await expect(admin.detail.dialog).toBeHidden();
      await expect(admin.detail.heading(title)).toBeVisible();

      await admin.detail.startDelete();
      await admin.detail.dialog.getByRole('button', { name: 'Delete' }).click();
      await expect(page).toHaveURL('/admin/projects/immich');

      await admin.list.searchFor(title);
      await admin.list.filter({ status: 'Any status' });
      await expect(page).toHaveURL(({ searchParams }) => searchParams.get('status') === 'any');
      await expect(admin.list.reports).toHaveCount(0);
    });
  });
}

test('the status of a closed report names the reason', async ({ admin, data }) => {
  const { id, title } = await data.createReport();
  await admin.detail.open(id);
  await expect(admin.detail.badge('Open')).toBeVisible();

  for (const reason of ['Resolved', 'Not planned', 'Duplicate', 'Spam']) {
    await admin.detail.edit({ status: 'Closed', reason });
    await expect(admin.detail.badge(`Closed · ${reason}`)).toBeVisible();
  }

  await admin.list.open();
  await admin.list.searchFor(title);
  await admin.list.filter({ status: 'Any status' });
  await expect(admin.list.row(title)).toContainText('Closed · Spam');

  await admin.list.filter({ status: 'Closed' });
  await expect(admin.list.row(title)).toContainText('Spam');
  await expect(admin.list.row(title)).not.toContainText('Closed');
});
