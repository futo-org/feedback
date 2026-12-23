import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { v7 } from 'uuid';
import { unstable_startWorker as startWorker } from 'wrangler';
import { busyAddresses, commonWords, persistPath } from './scale.ts';

const [batchSize = 100, batchCount = 50] = process.argv.slice(2).map(Number);
const warmupBatches = 5;

const pick = <T>(values: readonly T[]) => values[Math.floor(Math.random() * values.length)];
const newText = (words: number) => Array.from({ length: words }, () => pick(commonWords)).join(' ');

const newMessage = () => ({
  version: 1,
  id: v7(),
  createdAt: new Date().toISOString(),
  project: 'immich',
  kind: null,
  category: 'bug',
  title: newText(6),
  description: newText(180),
  appVersion: '2.4.0',
  platform: 'android',
  contactEmail: null,
  traceId: null,
  clientIp: pick(busyAddresses).ip,
  attachments:
    Math.random() < 0.1 ? [{ id: v7(), fileName: 'screenshot.png', contentType: 'image/png', size: 200_000 }] : [],
});

const copyPath = mkdtempSync(path.join(process.env.SCRATCH_DIR ?? tmpdir(), 'feedback-intake-'));
cpSync(persistPath, copyPath, { recursive: true });

const worker = await startWorker({
  config: 'wrangler.jsonc',
  entrypoint: 'scripts/scale-worker.ts',
  dev: { persist: copyPath, server: { port: 8791 }, inspector: false, logLevel: 'error' },
});

try {
  const times = [];
  let roundTrips = 0;
  let rowsRead = 0;
  let rowsWritten = 0;
  for (let batch = 0; batch < warmupBatches + batchCount; batch++) {
    const body = JSON.stringify(Array.from({ length: batchSize }, () => newMessage()));
    const startedAt = performance.now();
    const response = await worker.fetch('http://localhost/v1/queue', { method: 'POST', body });
    const result = (await response.json()) as { stored: number };
    times.push(performance.now() - startedAt);
    roundTrips = Number(response.headers.get('x-round-trips'));
    rowsRead = Number(response.headers.get('x-rows-read'));
    rowsWritten = Number(response.headers.get('x-rows-written'));
    if (result.stored !== batchSize) {
      throw new Error(`Batch ${batch} stored ${result.stored} of ${batchSize} reports`);
    }
  }

  const measured = times.slice(warmupBatches).toSorted((a, b) => a - b);
  const totalMs = measured.reduce((sum, time) => sum + time, 0);
  console.table({
    batchSize,
    batches: batchCount,
    roundTripsPerBatch: roundTrips,
    rowsReadPerBatch: rowsRead,
    rowsWrittenPerBatch: rowsWritten,
    reportsPerSecond: Math.round((batchSize * batchCount * 1000) / totalMs),
    medianBatchMs: Math.round(measured[Math.floor(measured.length / 2)]),
    slowestBatchMs: Math.round(measured.at(-1) ?? 0),
  });
} finally {
  await worker.dispose();
  rmSync(copyPath, { recursive: true, force: true });
}
