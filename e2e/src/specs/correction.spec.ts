import { encodeHandoff } from '@futo-org/feedback-sdk';
import { Constants } from '../constants.js';
import { newGeocodingData, newReport, newWord, signInAsAdmin } from '../data.js';
import { expect, test } from '../fixtures.js';

for (const [device, viewport] of Object.entries(Constants.Viewport)) {
  test.describe(`corrections on ${device.toLowerCase()}`, () => {
    test.use({ viewport });

    test('a correction typed by hand shows the actual and the expected value', async ({ app, context }) => {
      const city = newWord();
      await app.form.open();
      await app.form.startCorrection();
      await expect(app.form.kind).toHaveText('Reverse geocoding');
      await app.form.value('Location', 'Latitude').fill('91');
      await app.form.value('Location', 'Longitude').fill('-74.006');
      await app.form.value('Actual', 'City').fill('Hoboken');
      await app.form.value('Expected', 'City').fill(city);
      await app.form.send.click();

      const latitude = app.form.value('Location', 'Latitude');
      await expect(latitude).toBeFocused();
      await expect(latitude).toHaveAccessibleDescription('A number from -90 to 90');
      expect(await app.getContentWidth()).toBe(viewport.width);

      await latitude.fill('40.7128');
      await app.form.send.click();
      await expect(app.form.thanks).toBeVisible();

      await signInAsAdmin(context.request);
      await app.list.waitForReport(city);
      await app.list.report(city).click();

      await expect(app.detail.value('Latitude')).toHaveText('40.7128');
      await expect(app.detail.comparisonHeadings).toHaveText(['Field', 'Actual', 'Expected']);
      await expect(app.detail.comparison('Country')).toHaveText(['Country', '—', '—']);
      await expect(app.detail.comparison('City')).toHaveText([/City/, 'Hoboken', city]);
      expect(await app.getContentWidth()).toBe(viewport.width);
    });

    test('a correction link asks only for what it left out', async ({ app, context }) => {
      const { title } = newReport();
      const { expected, ...data } = newGeocodingData();
      const fragment = await encodeHandoff({
        version: 1,
        project: 'immich',
        title,
        kind: 'geocoding',
        appVersion: '4.0.0',
        data,
      });
      await app.form.open(`/#${fragment}`);
      await expect(app.form.alsoSent).toHaveText(
        'Also sent: version 2.4.0, build cities500-2026-11, app version 4.0.0.',
      );
      await expect(app.form.value('Location', 'Latitude')).toHaveValue('40.7128');
      await expect(app.form.value('Actual', 'City')).toHaveValue('Hoboken');
      await app.form.send.click();

      const country = app.form.value('Expected', 'Country');
      await expect(country).toBeFocused();
      await expect(country).toHaveAccessibleDescription('At least one expected value is required');

      await country.fill(expected.country);
      await app.form.value('Expected', 'State or region').fill(expected.state);
      await app.form.value('Expected', 'City').fill(expected.city);
      await app.form.send.click();
      await expect(app.form.thanks).toBeVisible();

      await signInAsAdmin(context.request);
      await app.list.waitForReport(title);
      await app.list.report(title).click();

      await expect(app.detail.value('Build')).toHaveText('cities500-2026-11');
      await expect(app.detail.comparison('State or region')).toHaveText([/State or region/, 'New Jersey', 'New York']);
      await app.detail.showData();
    });
  });
}
