import { test as base } from '@playwright/test';
import { App } from './app.js';
import { Data, signInAsAdmin } from './data.js';

type Fixtures = { app: App; data: Data; admin: App };

export const test = base.extend<Fixtures>({
  app: async ({ page }, use) => {
    await use(new App(page));
  },
  admin: async ({ app, context }, use) => {
    await signInAsAdmin(context.request);
    await use(app);
  },
  data: async ({ request }, use) => {
    await signInAsAdmin(request);
    await use(new Data(request));
  },
});

export { expect } from '@playwright/test';
