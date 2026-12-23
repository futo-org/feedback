import { execFileSync } from 'node:child_process';
import { constants, cpSync, existsSync, globSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as wait } from 'node:timers/promises';
import { unstable_startWorker as startWorker } from 'wrangler';
import { persistPath as seededPath, raisedApiKeyLimit } from '../scale.ts';
import { Constants } from './constants.ts';
import { getWorkerdPeaks } from './memory.ts';
import { startStub } from './stub.ts';
import { storedSchema, type Target, toCountSql } from './target.ts';

const { WorkerPort, StubPort, PersistPath, SubmitsPerMinute } = Constants.Local;

export const startLocalTarget = async ({ isSeeded }: { isSeeded: boolean }): Promise<Target> => {
  prepareState(isSeeded);
  const stub = await startStub(StubPort);
  const worker = await startWorker({
    config: 'wrangler.jsonc',
    entrypoint: 'scripts/load/worker.ts',
    bindings: {
      ...raisedApiKeyLimit,
      SUBMIT_RATE_LIMITER: {
        type: 'ratelimit',
        namespace_id: '1001',
        simple: { limit: SubmitsPerMinute, period: 60 },
      },
      O11Y_GATEWAY_URL: { type: 'plain_text', value: Constants.Stub.Origin },
      O11Y_TOKEN: { type: 'plain_text', value: Constants.Stub.GatewayToken },
    },
    dev: { persist: PersistPath, server: { port: WorkerPort }, inspector: false, watch: false, logLevel: 'error' },
  });
  await worker.fetch('http://localhost/health');
  const database = openDatabase('d1/miniflare-D1DatabaseObject');

  return {
    baseUrl: `http://localhost:${WorkerPort}`,
    count: async (runId) => storedSchema.parse(database.prepare(toCountSql(runId)).get()),
    getDeadLetters: async (accepted) => {
      const deadline = Date.now() + Constants.Stub.SettleMs;
      while (stub.counts.stored < accepted && Date.now() < deadline) {
        await wait(Constants.Drain.PollMs);
      }
      return Math.max(stub.counts.deadLetters, countDeadLetterObjects());
    },
    describe: (accepted) => {
      const { siteverify, requestMetrics, traces, consumerMetrics, gatewayBytes } = stub.counts;
      const gatewayRequests = requestMetrics + traces + consumerMetrics;
      return {
        outbound: stub.counts,
        outboundPerSubmit: ((siteverify + gatewayRequests) / accepted).toFixed(2),
        gatewayRequestsPerSubmit: (gatewayRequests / accepted).toFixed(2),
        gatewayBytesPerSubmit: Math.round(gatewayBytes / accepted),
        workerdPeakMebibytes: getWorkerdPeaks().join(', '),
      };
    },
    dispose: async () => {
      database.close();
      await worker.dispose();
      stub.stop();
      rmSync(PersistPath, { recursive: true, force: true });
    },
  };
};

const prepareState = (isSeeded: boolean) => {
  mkdirSync('../web/build', { recursive: true });
  rmSync(PersistPath, { recursive: true, force: true });
  if (!isSeeded) {
    execFileSync('wrangler', ['d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', PersistPath], {
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    return;
  }

  if (!existsSync(seededPath)) {
    throw new Error('Run pnpm --filter feedback-server seed:scale first');
  }
  cpSync(seededPath, PersistPath, { recursive: true, mode: constants.COPYFILE_FICLONE });
};

const openDatabase = (directory: string) => {
  const files = globSync(path.join(PersistPath, 'v3', directory, '*.sqlite'));
  const file = files.find((file) => path.basename(file) !== 'metadata.sqlite');
  if (!file) {
    throw new Error(`No database in ${directory}`);
  }

  return new DatabaseSync(file, { readOnly: true });
};

const countDeadLetterObjects = () => {
  const objects = openDatabase('r2/miniflare-R2BucketObject');
  const row = objects.prepare(`SELECT COUNT(*) AS count FROM _mf_objects WHERE key LIKE 'dead-letter/%'`).get();
  objects.close();
  return Number(row?.count);
};
