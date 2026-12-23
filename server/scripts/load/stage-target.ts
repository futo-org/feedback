import { z } from 'zod';
import { Constants } from './constants.ts';
import { storedSchema, type Target, toCountSql } from './target.ts';

const { HostLabel, DatabasePrefix, ApiUrl } = Constants.Stage;

const credentialsSchema = z.object({
  CLOUDFLARE_ACCOUNT_ID: z.string().min(1),
  CLOUDFLARE_API_TOKEN: z.string().min(1),
});
const databaseSchema = z.object({ uuid: z.string(), name: z.string() });
const databasesSchema = z.object({ result: z.array(databaseSchema) });
const rowsSchema = z.object({ results: z.tuple([storedSchema]) });
const querySchema = z.object({ result: z.tuple([rowsSchema]) });

export const openStageTarget = async (baseUrl: string): Promise<Target> => {
  const stage = new URL(baseUrl).hostname.split('.').find((label) => HostLabel.test(label));
  if (stage === undefined) {
    throw new Error('BASE_URL must be a stage deployed with mise run stage: its host has a local-<name> label');
  }

  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = credentialsSchema.parse(process.env);
  const call = async (path: string, init: RequestInit = {}): Promise<unknown> => {
    const response = await fetch(`${ApiUrl}/accounts/${account}/d1/database${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    });
    if (!response.ok) {
      throw new Error(`Cloudflare answered ${response.status}: ${await response.text()}`);
    }
    return response.json();
  };

  const name = `${DatabasePrefix}${stage}`;
  const { result: databases } = databasesSchema.parse(await call(`?name=${name}`));
  const database = databases.find((database) => database.name === name);
  if (!database) {
    throw new Error(`Database ${name} not found`);
  }

  return {
    baseUrl: baseUrl.replace(/\/$/, ''),
    count: async (runId) => {
      const body = JSON.stringify({ sql: toCountSql(runId) });
      const { result } = querySchema.parse(await call(`/${database.uuid}/query`, { method: 'POST', body }));
      return result[0].results[0];
    },
    getDeadLetters: async () => null,
    describe: () => ({}),
    dispose: async () => {},
  };
};
