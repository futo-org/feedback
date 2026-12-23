import { Constants } from '../constants.js';
import { newClientIp } from '../data.js';
import { expect, test } from '../fixtures.js';

for (const [device, viewport] of Object.entries(Constants.Viewport)) {
  test.describe(`one address on ${device.toLowerCase()}`, () => {
    test.use({ viewport });

    test('staff deletes every report from the address of a report', async ({ admin, data, page }) => {
      const ip = newClientIp();
      const spam = await data.createReport({ ip });
      const junk = await data.createReport({ ip });
      const other = await data.createReport({ ip: newClientIp() });
      await admin.detail.open(spam.id);

      await admin.detail.link(ip).click();
      await expect(admin.list.address(ip)).toBeVisible();
      await expect(admin.list.reports).toHaveCount(2);
      await expect(admin.list.report(junk.title)).toBeVisible();

      await admin.list.startDeleteAll();
      await expect(admin.list.dialog).toContainText(`This deletes all 2 reports from ${ip}.`);
      await admin.list.dialog.getByRole('button', { name: 'Delete all' }).click();

      await expect(page.getByText('2 reports deleted')).toBeVisible();
      await expect(admin.list.address(ip)).toBeVisible();
      await expect(admin.list.reports).toHaveCount(0);

      await admin.detail.open(other.id);
      await expect(admin.detail.heading(other.title)).toBeVisible();
    });

    test('staff clears the address filter', async ({ admin, data, page }) => {
      const ip = newClientIp();
      const { id } = await data.createReport({ ip });
      await admin.detail.open(id);
      await admin.detail.link(ip).click();
      await expect(admin.list.reports).toHaveCount(1);

      await admin.list.crumb('All feedback').click();

      await expect(page).toHaveURL('/admin/feedback?status=any');
      await expect(admin.list.address(ip)).toHaveCount(0);
    });
  });
}
