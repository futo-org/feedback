import { AxeBuilder } from '@axe-core/playwright';
import { Category, CloseReason, SignInFailure } from '@futo-org/feedback-sdk';
import { newDiagnosticsData } from '@futo-org/feedback-sdk/test/stubs';
import type { Page } from '@playwright/test';
import { Constants } from '../constants.js';
import { newDateTimeData, newGeocodingData, newWord, type Data } from '../data.js';
import { expect, test } from '../fixtures.js';

const { Axe } = Constants;

const findViolations = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations
    .filter(({ impact }) => Axe.BlockingImpacts.has(impact ?? ''))
    .flatMap(({ id, nodes }) => nodes.map(({ html, target }) => ({ id, html, target: target.join(' ') })))
    .filter((node) => Axe.LibraryViolations.every(({ rule, html }) => node.id !== rule || !node.html.includes(html)));
};

const createOneOfEach = async (data: Data, word: string) => {
  const title = `Upload stalls ${word}`;
  const reports = await Promise.all([
    data.createReport({ title }),
    data.createReport({ title, category: Category.Feature }),
    data.createReport({ title, category: Category.Improvement }),
    data.createReport({ title, category: Category.Question }),
    data.createReport({ title, category: Category.Correction, kind: 'geocoding', data: newGeocodingData() }),
    data.createReport({ title, category: Category.ThankYou }),
    data.createReport({ title, category: Category.Other }),
  ]);
  const [, ...closable] = reports;
  await Promise.all(Object.values(CloseReason).map((reason, index) => data.closeReport(closable[index].id, reason)));
  return reports;
};

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`accessibility in ${colorScheme}`, () => {
    test.use({ colorScheme });

    test('form', async ({ app, page }) => {
      await app.form.open();
      await expect(app.form.send).toBeEnabled();

      expect(await findViolations(page)).toEqual([]);
    });

    test('form with invalid fields', async ({ app, page }) => {
      await app.form.open();
      await app.form.send.click();
      await expect(app.form.description).toHaveAttribute('aria-invalid', 'true');

      expect(await findViolations(page)).toEqual([]);
    });

    test('correction form with invalid fields', async ({ app, page }) => {
      await app.form.open();
      await app.form.startCorrection();
      await app.form.send.click();
      await expect(app.form.value('Location', 'Latitude')).toHaveAttribute('aria-invalid', 'true');

      expect(await findViolations(page)).toEqual([]);
    });

    test('form without a spam check', async ({ app, page }) => {
      await page.route(Constants.Turnstile.ScriptUrl, (route) => route.abort());
      await app.form.visit();
      await expect(app.form.retry).toBeVisible();

      expect(await findViolations(page)).toEqual([]);
    });

    test('feedback list', async ({ admin, data, page }) => {
      const word = newWord();
      await createOneOfEach(data, word);
      await admin.list.open();
      await admin.list.searchFor(word);
      await admin.list.filter({ status: 'Any status', project: 'Immich' });
      await expect(admin.list.reports).toHaveCount(7);

      expect(await findViolations(page)).toEqual([]);
    });

    test('feedback detail of every category and status', async ({ admin, data, page }) => {
      for (const { id, title } of await createOneOfEach(data, newWord())) {
        await admin.detail.open(id);
        await expect(admin.detail.heading(title)).toBeVisible();

        expect(await findViolations(page)).toEqual([]);
      }
    });

    test('feedback detail with attached data', async ({ admin, data, page }) => {
      const { id } = await data.createReport({
        contactEmail: 'sam@example.com',
        kind: 'datetime',
        data: newDateTimeData(),
      });
      await admin.detail.open(id);
      await admin.detail.showData();

      expect(await findViolations(page)).toEqual([]);
    });

    test('feedback detail with a comment', async ({ admin, data, page }) => {
      const { id } = await data.createReport();
      await admin.detail.open(id);
      await admin.detail.addComment('Asked for a log.');
      await expect(admin.detail.comments).toHaveCount(1);

      expect(await findViolations(page)).toEqual([]);
    });

    test('feedback detail of a correction', async ({ admin, data, page }) => {
      const { id } = await data.createReport({
        category: Category.Correction,
        kind: 'geocoding',
        data: newGeocodingData(),
      });
      await admin.detail.open(id);
      await expect(admin.detail.comparison('City')).toHaveCount(3);

      expect(await findViolations(page)).toEqual([]);
    });

    test('feedback detail with diagnostics', async ({ admin, data, page }) => {
      const { id } = await data.createReport({ kind: 'diagnostics', data: newDiagnosticsData() });
      await admin.detail.open(id);
      await expect(admin.detail.value('Page')).toBeVisible();

      expect(await findViolations(page)).toEqual([]);
    });

    test('projects', async ({ admin, page }) => {
      await admin.projects.open();

      expect(await findViolations(page)).toEqual([]);
    });

    test('list of a project', async ({ admin, data, page }) => {
      const { title } = await data.createReport();
      await admin.list.openProject('immich');
      await admin.list.searchFor(title);
      await expect(admin.list.report(title)).toBeVisible();

      expect(await findViolations(page)).toEqual([]);
    });

    test('account menu', async ({ admin, page }) => {
      await admin.projects.open();
      await page.getByRole('button', { name: 'Account' }).click();
      await expect(page.getByRole('dialog', { name: 'Account' })).toHaveCSS('opacity', '1');

      expect(await findViolations(page)).toEqual([]);
    });

    test('settings with an API key', async ({ admin, page }) => {
      const name = `Poller ${newWord()}`;
      await admin.apiKeys.open();
      await admin.apiKeys.create({ name, permission: 'Read reports' });
      await admin.apiKeys.closeSecret();
      await expect(admin.apiKeys.key(name)).toBeVisible();

      expect(await findViolations(page)).toEqual([]);
    });

    for (const [device, viewport] of Object.entries(Constants.Viewport)) {
      test.describe(`on ${device.toLowerCase()}`, () => {
        test.use({ viewport });

        test('sign-in failure', async ({ app, page }) => {
          await app.signInFailed.open(SignInFailure.NoAccess);

          expect(await findViolations(page)).toEqual([]);
          expect(await app.getContentWidth()).toBe(viewport.width);
        });
      });
    }
  });
}
