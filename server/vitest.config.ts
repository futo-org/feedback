import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig(async () => {
  const migrations = await readD1Migrations(path.join(import.meta.dirname, 'migrations'));
  const intakeAlerts = await readFile(path.join(import.meta.dirname, '../o11y/alerts/feedback-intake.yaml'), 'utf8');

  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.jsonc' },
        miniflare: {
          queueConsumers: { 'feedback-intake': { maxBatchTimeout: 0 } },
          bindings: {
            TEST_MIGRATIONS: migrations,
            TEST_INTAKE_ALERTS: intakeAlerts,
            OIDC_ISSUER: 'https://staff.idp.test/staff',
            O11Y_GATEWAY_URL: '',
            O11Y_TOKEN: '',
          },
        },
      }),
    ],
    test: {
      setupFiles: ['./src/test/setup.ts'],
      onConsoleLog: (log: string) => !log.startsWith('o11y: not sent'),
    },
  };
});
