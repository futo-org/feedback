import { Constants } from '../constants.js';
import { expect, test } from '../fixtures.js';

for (const [device, viewport] of Object.entries(Constants.Viewport)) {
  test.describe(`comments on ${device.toLowerCase()}`, () => {
    test.use({ viewport });

    test('a comment shows after it is added and goes after confirming', async ({ admin, data }) => {
      const { id } = await data.createReport();
      await admin.detail.open(id);
      await expect(admin.detail.comments).toHaveCount(0);

      await admin.detail.addComment('Asked for a log.\nWaiting.');
      await expect(admin.detail.comments).toHaveCount(1);
      await expect(admin.detail.comments).toContainText('Avery Admin');
      await expect(admin.detail.comments.getByRole('img', { name: 'Admin' })).toBeVisible();
      await expect(admin.detail.comments.getByText('Asked for a log.\nWaiting.')).toBeVisible();

      await admin.detail.startDeleteComment();
      await admin.detail.dialog.getByRole('button', { name: 'Cancel' }).click();
      await expect(admin.detail.dialog).toBeHidden();
      await expect(admin.detail.comments).toHaveCount(1);

      await admin.detail.startDeleteComment();
      await admin.detail.dialog.getByRole('button', { name: 'Delete' }).click();
      await expect(admin.detail.comments).toHaveCount(0);
    });
  });
}
