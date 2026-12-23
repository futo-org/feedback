import { Constants as Sdk } from '@futo-org/feedback-sdk';
import { newWord } from '../data.js';
import { expect, test } from '../fixtures.js';

test('a key is shown once, works, and stops working once deleted', async ({ admin, baseURL }) => {
  const name = `Poller ${newWord()}`;
  await admin.apiKeys.open();

  const secret = await admin.apiKeys.create({ name, permission: 'Read reports' });
  const getStatus = async () => {
    const response = await fetch(new URL(Sdk.Api.FeedbackPath, baseURL), {
      headers: { authorization: `Bearer ${secret}` },
    });
    return response.status;
  };
  await admin.apiKeys.closeSecret();

  await admin.apiKeys.open();
  await expect(admin.apiKeys.key(name)).toContainText('Avery Admin');
  await expect(admin.page.getByText(secret)).toHaveCount(0);
  expect(await getStatus()).toBe(200);

  await admin.apiKeys.delete(name);
  await expect(admin.apiKeys.key(name)).toHaveCount(0);
  expect(await getStatus()).toBe(401);
});
