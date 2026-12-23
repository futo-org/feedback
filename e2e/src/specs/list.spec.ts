import { Category, Platform } from '@futo-org/feedback-sdk';
import { Constants } from '../constants.js';
import { newReport, newWord } from '../data.js';
import { expect, test } from '../fixtures.js';

test('filters by project, category and status', async ({ admin, data }) => {
  const word = newWord();
  const [bug, feature, note] = await Promise.all([
    data.createReport({ title: `Bug ${word}` }),
    data.createReport({ title: `Feature ${word}`, category: Category.Feature }),
    data.createReport({ title: `Note ${word}`, project: 'futo-notes' }),
  ]);
  await admin.detail.open(bug.id);
  await admin.detail.resolve();

  await admin.list.open();
  await admin.list.searchFor(word);
  await expect(admin.list.reports).toHaveCount(2);

  await admin.list.filter({ project: 'FUTO Notes' });
  await expect(admin.list.reports).toHaveText([note.title]);

  await admin.list.filter({ project: 'All projects', category: 'Feature request' });
  await expect(admin.list.reports).toHaveText([feature.title]);

  await admin.list.filter({ category: 'All categories', status: 'Closed' });
  await expect(admin.list.reports).toHaveText([bug.title]);

  await admin.list.filter({ reason: 'Resolved' });
  await expect(admin.list.reports).toHaveText([bug.title]);

  await admin.list.filter({ reason: 'Duplicate' });
  await expect(admin.list.reports).toHaveCount(0);

  await admin.list.filter({ status: 'Any status', reason: 'Any reason' });
  await expect(admin.list.reports).toHaveCount(3);
});

test('finds a report by a word in its description', async ({ admin, data }) => {
  const word = newWord();
  const report = await data.createReport({ title: 'Upload stalls', description: `It stops near ${word} every time` });
  await data.createReport();

  await admin.list.open();
  await admin.list.searchFor(word);

  await expect(admin.list.reports).toHaveText([report.title]);
});

test('reports without a title are told apart by their description', async ({ admin, data }) => {
  const word = newWord();
  const report = { title: undefined, platform: Platform.Web };
  await data.createReport({ ...report, description: `Upload stops ${word}\nEvery time` });
  await data.createReport({ ...report, description: `Map stays grey ${word}` });

  await admin.list.open();
  await admin.list.searchFor(word);

  await expect(admin.list.reports).toHaveText(['Bug from immich-web', 'Bug from immich-web']);
  await expect(admin.list.reports.nth(0)).toHaveAccessibleDescription(`Map stays grey ${word}`);
  await expect(admin.list.reports.nth(1)).toHaveAccessibleDescription(`Upload stops ${word}`);
  await expect(admin.list.row(`Upload stops ${word}`)).toBeVisible();
});

test('a search with too many words says so', async ({ admin }) => {
  await admin.list.open();
  const url = admin.page.url();

  await admin.list.search.fill('the upload of my album stops at the third photo again');
  await admin.list.search.press('Enter');

  await expect(admin.list.search).toHaveAccessibleDescription('Expected at most 10 words');
  expect(admin.page.url()).toBe(url);

  await admin.list.searchFor('the upload of my album stops at the third photo');
  await expect(admin.list.search).toHaveAccessibleDescription('');
});

test('pages through more than fifty reports', async ({ admin, data }) => {
  const word = newWord();
  await Promise.all(Array.from({ length: 51 }, () => data.createReport(newReport(word))));

  await admin.list.open();
  await admin.list.searchFor(word);
  await expect(admin.list.reports).toHaveCount(50);

  await admin.list.next.click();
  await expect(admin.list.reports).toHaveCount(1);

  await admin.list.previous.click();
  await expect(admin.list.reports).toHaveCount(50);
});

test('a row and its report name the category', async ({ admin, data }) => {
  const { title } = await data.createReport({ category: Category.Feature });
  await admin.list.open();
  await admin.list.searchFor(title);
  await expect(admin.list.category(title, 'Feature request')).toBeVisible();

  await admin.list.report(title).click();
  await expect(admin.detail.badge('Feature request')).toBeVisible();
});

for (const [device, viewport] of Object.entries(Constants.Viewport)) {
  test.describe(`filters on ${device.toLowerCase()}`, () => {
    test.use({ viewport });

    test('only the status is outside the filter dialog', async ({ admin }) => {
      await admin.list.open();
      await expect(admin.list.inlineFilters).toHaveCount(1);
      await expect(admin.list.inlineFilters).toHaveAccessibleName('Status');
      await expect(admin.list.filters).toHaveAccessibleName('Filters');

      await admin.list.filter({ status: 'Closed' });
      await expect(admin.list.filters).toHaveAccessibleName('Filters');

      await admin.list.filter({ project: 'Immich', category: 'Bug', reason: 'Spam' });
      await expect(admin.list.filters).toHaveAccessibleName('Filters, 3 active');

      await admin.list.filter({ status: 'Open' });
      await expect(admin.list.filters).toHaveAccessibleName('Filters, 2 active');
    });
  });
}
