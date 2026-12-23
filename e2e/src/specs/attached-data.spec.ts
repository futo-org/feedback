import { encodeHandoff } from '@futo-org/feedback-sdk';
import { newDateTimeData, newReport } from '../data.js';
import { expect, test } from '../fixtures.js';

const newLongData = (length: number) => {
  const { evidence, ...data } = newDateTimeData();
  return { ...data, evidence: { ...evidence, tags: { Comment: 'a'.repeat(length) } } };
};

test('a report with a very long word opens for staff', async ({ admin, data }) => {
  const { id } = await data.createReport({ kind: 'datetime', data: newLongData(250_000) });
  await admin.detail.open(id);
  await admin.detail.showData();
});

test('a link with a very long word opens the form', async ({ app, page }) => {
  const { title } = newReport();
  const data = newLongData(100_000);
  await app.form.visit(`/#${await encodeHandoff({ version: 1, project: 'immich', title, kind: 'datetime', data })}`);
  await expect(page.getByText('"version": 1')).toBeVisible();
});
