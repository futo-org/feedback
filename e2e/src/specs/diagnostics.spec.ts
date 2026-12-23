import { Category, Constants as Sdk, Platform } from '@futo-org/feedback-sdk';
import { fileStub, newDiagnosticsData } from '@futo-org/feedback-sdk/test/stubs';
import { readFile } from 'node:fs/promises';
import { Constants } from '../constants.js';
import { newReport, signInAsAdmin } from '../data.js';
import { expect, test } from '../fixtures.js';

test('a page of another site sends diagnostics and a screenshot to staff', async ({ app, baseURL, context, page }) => {
  const { description } = newReport();
  const error = {
    message: 'Not found',
    code: '404',
    stack: 'Error: Not found\nat load (/_app/immutable/nodes/2.js:1:2)',
  };
  await context.grantPermissions(['local-network-access']);
  await page.route(Constants.OtherSiteUrl, (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await page.goto(Constants.OtherSiteUrl);

  const answer = await page.evaluate(
    async ({ url, report, screenshot }) => {
      const form = new FormData();
      form.append('body', JSON.stringify(report));
      form.append('attachment', new File([new Uint8Array(screenshot)], 'screenshot.jpg', { type: 'image/jpeg' }));
      const response = await fetch(url, { method: 'POST', body: form });
      return { status: response.status, body: await response.json() };
    },
    {
      url: `${baseURL}${Sdk.Api.SubmitPath}`,
      report: {
        project: 'immich',
        kind: 'diagnostics',
        category: Category.Bug,
        description,
        appVersion: '4.0.0',
        platform: Platform.Web,
        data: newDiagnosticsData({ error }),
      },
      screenshot: [...fileStub.jpeg],
    },
  );
  expect(answer).toEqual({ status: 201, body: { id: expect.any(String) } });

  await signInAsAdmin(context.request);
  await app.list.waitForReport(description);
  await app.list.report(description).click();

  for (const [label, value] of [
    ['Error', 'Not found (404)'],
    ['Page', '/(user)/photos/[[assetId=id]]'],
    ['Browser', 'Mozilla/5.0 (X11; Linux x86_64; rv:152.0) Gecko/20100101 Firefox/152.0'],
    ['Window size', '1440 × 900, pixel ratio 2'],
    ['Language', 'en'],
    ['Theme', 'Dark'],
    ['HTTPS', 'Yes'],
    ['Installed app', 'No'],
    ['Build', '12345678'],
    ['Commit', 'c1404a48f3'],
  ]) {
    await expect(app.detail.value(label)).toHaveText(value);
  }
  expect(await app.detail.value('Stack trace').innerText()).toBe(error.stack);
  await expect(page.getByRole('table')).toHaveCount(0);

  const download = await app.detail.download('screenshot.jpg');
  expect(await readFile(await download.path())).toEqual(Buffer.from(fileStub.jpeg));
});
