import type { DatabaseSync } from 'node:sqlite';
import { createScaleCopy, hashRows, startScaleWorker } from './scale-copy.ts';
import { busyAddresses } from './scale.ts';

const [clientIp = busyAddresses[0].ip] = process.argv.slice(2);

const copy = createScaleCopy();

const summarize = (db: DatabaseSync, lastUpdateSeq: number) => {
  const count = (condition: string) =>
    Number(db.prepare(`SELECT COUNT(*) AS count FROM feedback WHERE ${condition}`).get()?.count);
  const isFrom = `client_ip = '${clientIp}'`;
  const isDeletedNow = `update_seq > ${lastUpdateSeq}`;
  return {
    reports: count('TRUE'),
    liveFromAddress: count(`${isFrom} AND deleted_at IS NULL`),
    liveFromOthers: count(`client_ip IS NOT '${clientIp}' AND deleted_at IS NULL`),
    deletedNow: count(`${isDeletedNow} AND ${isFrom} AND deleted_at IS NOT NULL AND updated_at = deleted_at`),
    changedFromOthers: count(`${isDeletedNow} AND client_ip IS NOT '${clientIp}'`),
    outOfOrder: count(
      `${isDeletedNow} AND seq < (SELECT seq FROM feedback AS previous WHERE previous.update_seq = feedback.update_seq - 1 AND ${lastUpdateSeq} < previous.update_seq)`,
    ),
    searchRows: Number(db.prepare('SELECT COUNT(*) AS count FROM feedback_search_docsize').get()?.count),
    deletedSearchRows: count('deleted_at IS NOT NULL AND seq IN (SELECT id FROM feedback_search_docsize)'),
    othersHash: hashRows(db, `SELECT * FROM feedback WHERE client_ip IS NOT '${clientIp}' ORDER BY seq`),
  };
};

const deleteAll = async () => {
  const worker = await startScaleWorker(copy.copyPath);
  try {
    const calls = [];
    for (;;) {
      const startedAt = performance.now();
      const response = await worker.fetch('http://localhost/v1/delete-by-address', { method: 'POST', body: clientIp });
      const text = await response.text();
      if (!response.ok) {
        throw new Error(`Call ${calls.length + 1} answered ${response.status}: ${text}`);
      }

      const { deleted, hasMore } = JSON.parse(text);
      calls.push({
        ms: performance.now() - startedAt,
        deleted,
        rowsRead: Number(response.headers.get('x-rows-read')),
        roundTrips: Number(response.headers.get('x-round-trips')),
      });
      if (!hasMore) {
        return calls;
      }
    }
  } finally {
    await worker.dispose();
  }
};

try {
  const lastUpdateSeq = copy.withDatabase((db) =>
    Number(db.prepare('SELECT MAX(update_seq) AS last FROM feedback').get()?.last),
  );
  const before = copy.withDatabase((db) => summarize(db, lastUpdateSeq));
  const calls = await deleteAll();
  const after = copy.withDatabase((db) => summarize(db, lastUpdateSeq));

  console.table({ before, after });
  const times = calls.map(({ ms }) => ms).toSorted((a, b) => a - b);
  console.table({
    calls: calls.length,
    deleted: calls.reduce((total, { deleted }) => total + deleted, 0),
    medianMs: Math.round(times[Math.floor(times.length / 2)]),
    slowestMs: Math.round(times.at(-1) ?? 0),
    totalMs: Math.round(times.reduce((total, ms) => total + ms, 0)),
    mostRowsRead: Math.max(...calls.map(({ rowsRead }) => rowsRead)),
    roundTripsPerCall: Math.max(...calls.map(({ roundTrips }) => roundTrips)),
  });
} finally {
  copy.remove();
}
