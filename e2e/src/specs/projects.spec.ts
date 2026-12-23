import { Constants } from '../constants.js';
import { newClientIp, newWord } from '../data.js';
import { expect, test } from '../fixtures.js';

for (const [device, viewport] of Object.entries(Constants.Viewport)) {
  test.describe(`projects on ${device.toLowerCase()}`, () => {
    test.use({ viewport });

    test('staff goes from a card to the list of a project, a report and back', async ({ admin, data, page }) => {
      const word = newWord();
      const note = await data.createReport({ title: `Note ${word}`, project: 'futo-notes' });
      await data.createReport({ title: `Photo ${word}` });
      await admin.projects.open();
      expect(await admin.getContentWidth()).toBe(viewport.width);

      await admin.projects.card('FUTO Notes').click();
      await expect(page).toHaveURL('/admin/projects/futo-notes');
      await admin.list.searchFor(word);
      await expect(admin.list.reports).toHaveText([note.title]);
      await expect(admin.list.row(note.title)).not.toContainText('FUTO Notes');

      await admin.list.report(note.title).click();
      await expect(admin.detail.heading(note.title)).toBeVisible();
      await expect(page).toHaveURL(`/admin/feedback/${note.id}?query=${word}`);

      await admin.list.crumb('FUTO Notes').click();
      await expect(page).toHaveURL(`/admin/projects/futo-notes?query=${word}`);
      await expect(admin.list.reports).toHaveText([note.title]);

      await admin.list.crumb('Projects').click();
      await expect(page).toHaveURL('/admin');
    });
  });
}

test('a card counts the open reports of its project', async ({ admin, data }) => {
  await data.createReport({ project: 'futo-notes' });

  await expect(async () => {
    const count = await data.getOpenCount('futo-notes');
    await admin.projects.open();
    await expect(admin.projects.card('FUTO Notes')).toHaveText(`FUTO Notes ${count} open`, {
      timeout: Constants.Timeout.Attempt,
    });
  }).toPass();
});

test('all feedback lists the reports of every project', async ({ admin, data, page }) => {
  const word = newWord();
  await data.createReport({ title: `Note ${word}`, project: 'futo-notes' });
  await data.createReport({ title: `Photo ${word}` });
  await admin.projects.open();

  await admin.projects.allFeedback.click();
  await expect(page).toHaveURL('/admin/feedback');
  await admin.list.searchFor(word);

  await expect(admin.list.reports).toHaveCount(2);
  await expect(admin.list.row(`Note ${word}`)).toContainText('FUTO Notes');
});

test('the list of a project does not filter by project', async ({ admin }) => {
  await admin.list.openProject('immich', '?project=futo-notes&category=bug');
  await expect(admin.list.filters).toHaveAccessibleName('Filters, 1 active');

  await admin.list.filters.click();

  await expect(admin.list.dialog.getByRole('combobox', { name: 'Category' })).toBeVisible();
  await expect(admin.list.dialog.getByRole('combobox', { name: 'Project' })).toHaveCount(0);
});

test('the list of a project never deletes a whole address', async ({ admin, data, page }) => {
  const ip = newClientIp();
  await data.createReport({ ip });

  await admin.list.openProject('immich', `?status=any&clientIp=${encodeURIComponent(ip)}`);

  await expect(admin.list.reports).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'More actions' })).toHaveCount(0);
});

test('an unknown project is not found and leads back to the projects', async ({ admin, page }) => {
  await admin.page.goto('/admin/projects/photos');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();

  await page.getByRole('link', { name: 'Projects' }).click();

  await expect(admin.projects.card('Immich')).toBeVisible();
});
