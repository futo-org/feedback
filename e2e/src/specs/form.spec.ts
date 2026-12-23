import { Category, Constants as Sdk, encodeHandoff, Platform } from '@futo-org/feedback-sdk';
import { readFile } from 'node:fs/promises';
import { Constants } from '../constants.js';
import { newReport, newWord, signInAsAdmin } from '../data.js';
import { expect, test } from '../fixtures.js';

const newLog = (name: string) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(`${name} ${newWord()} é\n`) });

test('a submitted report shows up in the admin list', async ({ app, context }) => {
  const report = newReport();
  await app.form.open();
  await app.form.fill(report);
  await app.form.send.click();
  await expect(app.form.thanks).toBeVisible();

  await signInAsAdmin(context.request);
  await app.list.waitForReport(report.title);
});

test('links to the privacy policy of the chosen project', async ({ app }) => {
  await app.form.visit();

  await app.form.chooseProject('Immich');
  await expect(app.form.policy('Immich')).toHaveAttribute('href', 'https://immich.app/privacy-policy');

  await app.form.chooseProject('FUTO Notes');
  await expect(app.form.policy('FUTO Notes')).toHaveAttribute('href', 'https://notes.futo.tech/privacy');
  await expect(app.form.policy('Immich')).toBeHidden();
});

for (const [device, viewport] of Object.entries(Constants.Viewport)) {
  test.describe(`invalid fields on ${device.toLowerCase()}`, () => {
    test.use({ viewport });

    test.beforeEach(async ({ app }) => {
      await app.form.open();
      await app.form.fill({ title: 'ab', description: 'The upload stops' });
      await app.form.contactEmail.fill('sam@');
      await app.form.send.click();
    });

    test('focuses the first one and shows each error next to its field', async ({ app }) => {
      await expect(app.form.title).toBeFocused();
      await expect(app.form.title).toBeInViewport({ ratio: 1 });
      await expect(app.form.error(app.form.title, 'At least 3 characters')).toBeVisible();
      await expect(app.form.error(app.form.contactEmail, 'Not a valid email address')).toBeVisible();
      await expect(app.form.thanks).toBeHidden();
    });

    test('announces each error with its field', async ({ app }) => {
      await expect(app.form.title).toHaveAccessibleDescription(/At least 3 characters/, {
        timeout: Constants.Timeout.Announcement,
      });
      await expect(app.form.title).toHaveAttribute('aria-invalid', 'true');
      await expect(app.form.contactEmail).toHaveAccessibleDescription(/Not a valid email address/, {
        timeout: Constants.Timeout.Announcement,
      });
      await expect(app.form.contactEmail).toHaveAttribute('aria-invalid', 'true');
    });

    test('drops the error of a corrected field and keeps its description', async ({ app }) => {
      await app.form.contactEmail.fill('sam@example.com');

      await expect(app.form.contactEmail).toHaveAccessibleDescription(
        'Only project staff can see it. Without it we cannot reply to you.',
      );
      await expect(app.form.contactEmail).not.toHaveAttribute('aria-invalid');
    });
  });
}

test('an empty form announces every required field', async ({ app }) => {
  await app.form.open();
  await app.form.send.click();

  await expect(app.form.project).toBeFocused();
  for (const { field, message } of [
    { field: app.form.project, message: 'Required' },
    { field: app.form.category, message: 'Required' },
    { field: app.form.description, message: 'Required' },
  ]) {
    await expect(field).toHaveAccessibleDescription(message);
    await expect(field).toHaveAttribute('aria-invalid', 'true');
  }
});

test('sending with a refused file focuses it and announces why', async ({ app }) => {
  await app.form.open();
  await app.form.fill(newReport());
  await app.form.attach([{ name: 'empty.log', mimeType: 'text/plain', buffer: Buffer.alloc(0) }]);
  await expect(app.form.attachment('empty.log')).toContainText('Empty file');
  await app.form.send.click();

  await expect(app.form.removeButton('empty.log')).toBeFocused();
  await expect(app.form.removeButton('empty.log')).toHaveAccessibleDescription('Empty file');
});

test('attachments the server refuses are shown and announced', async ({ app, page }) => {
  await page.route(`**${Sdk.Api.SubmitPath}`, (route) =>
    route.fulfill({
      status: 400,
      json: { message: 'Validation failed', errors: [{ path: 'attachments', message: 'At most 3 files' }] },
    }),
  );
  await app.form.open();
  await app.form.fill(newReport());
  await app.form.send.click();

  await expect(page.getByText('At most 3 files')).toBeVisible();
  await expect(app.form.chooseFiles).toBeFocused();
  await expect(app.form.chooseFiles).toHaveAccessibleDescription('At most 3 files');
});

test('attached files can be removed, stop at three and download unchanged', async ({ app, context }) => {
  const report = newReport();
  const [first, second, third, fourth] = ['first.log', 'second.log', 'third.log', 'fourth.log'].map((name) =>
    newLog(name),
  );
  await app.form.open();
  await app.form.fill(report);

  await expect(app.form.attachmentGroup).toHaveAccessibleName('Attachments (optional)');
  await expect(app.form.chooseFiles).toHaveAccessibleName('Choose files');
  await app.form.attach([first]);
  await expect(app.form.attachment(first.name)).toBeVisible();
  await app.form.removeAttachment(first.name);
  await expect(app.form.attachments).toHaveCount(0);

  await app.form.attach([first, second, third]);
  await expect(app.form.attachments).toHaveCount(3);
  await app.form.attach([fourth]);
  await expect(app.form.attachment(fourth.name)).toContainText('At most 3 files');
  await app.form.send.click();
  await expect(app.form.thanks).toBeHidden();

  await app.form.removeAttachment(fourth.name);
  await app.form.send.click();
  await expect(app.form.thanks).toBeVisible();

  await signInAsAdmin(context.request);
  await app.list.waitForReport(report.title);
  await app.list.report(report.title).click();

  for (const file of [first, second, third]) {
    const download = await app.detail.download(file.name);
    expect(download.suggestedFilename()).toBe(file.name);
    expect(await readFile(await download.path())).toEqual(file.buffer);
  }
});

test('a handoff link fills in the form', async ({ app, page }) => {
  const report = newReport();
  const fragment = await encodeHandoff({
    version: 1,
    project: 'immich',
    category: Category.Feature,
    ...report,
    appVersion: '4.0.0',
    platform: Platform.Android,
  });

  await app.form.open(`/#${fragment}`);

  await expect(app.form.title).toHaveValue(report.title);
  await expect(app.form.description).toHaveValue(report.description);
  await expect(app.form.category).toHaveText('Feature request');
  await expect(app.form.appVersion).toHaveValue('4.0.0');
  await expect(app.form.platform).toHaveText('Android');
  await expect(app.form.project).toHaveCount(0);

  await app.form.send.click();
  await expect(app.form.thanks).toBeVisible();
  expect(new URL(page.url()).hash).toBe('');
});
