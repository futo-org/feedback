import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { getPlatformProxy } from 'wrangler';
import { createScaleCopy, hashRows, startScaleWorker } from './scale-copy.ts';

const [marked = 20_000, staleSearchRows = 1000] = process.argv.slice(2).map(Number);
const day = 24 * 60 * 60 * 1000;
const graceDays = 30;
const keptObjectsPerKind = 500;
const purgeableSql = `SELECT id FROM feedback WHERE deleted_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-${graceDays} days')`;

const copy = createScaleCopy();
const { copyPath } = copy;

const markDeleted = (db: DatabaseSync) => {
  const ids = db
    .prepare('SELECT id, seq FROM feedback WHERE deleted_at IS NULL AND seq % 45 = 0 ORDER BY seq LIMIT ?')
    .all(marked) as { id: string; seq: number }[];
  const markOne = db.prepare('UPDATE feedback SET deleted_at = ? WHERE id = ?');
  db.exec('BEGIN');
  for (const [index, { id }] of ids.entries()) {
    markOne.run(new Date(Date.now() - (graceDays + 1 + (index % 300)) * day).toISOString(), id);
  }
  const unindexed = ids.slice(staleSearchRows).map(({ seq }) => seq);
  db.exec(`DELETE FROM feedback_search WHERE rowid IN (${unindexed.join(',')})`);
  db.exec('COMMIT');
  return ids.length;
};

const getObjectKeys = (db: DatabaseSync, reports: string) =>
  [
    `SELECT 'feedback/' || feedback_id || '/' || id AS key FROM attachment WHERE feedback_id IN (${reports})`,
    `SELECT 'feedback/' || id || '/data.json' AS key FROM feedback WHERE kind IS NOT NULL AND id IN (${reports})`,
  ].map((query) => db.prepare(query).all() as { key: string }[]);

const summarize = (db: DatabaseSync) => {
  const measure = (query: string) => Object.values(db.prepare(query).get() ?? {}).map(Number)[0];
  const pageSize = measure('PRAGMA page_size');
  return {
    reports: measure('SELECT COUNT(*) FROM feedback'),
    liveReports: measure('SELECT COUNT(*) FROM feedback WHERE deleted_at IS NULL'),
    purgeable: measure(`SELECT COUNT(*) FROM (${purgeableSql})`),
    inGracePeriod: measure(
      `SELECT COUNT(*) FROM feedback WHERE deleted_at IS NOT NULL AND id NOT IN (${purgeableSql})`,
    ),
    attachments: measure('SELECT COUNT(*) FROM attachment'),
    orphanedAttachments: measure('SELECT COUNT(*) FROM attachment WHERE feedback_id NOT IN (SELECT id FROM feedback)'),
    comments: measure('SELECT COUNT(*) FROM comment'),
    orphanedComments: measure('SELECT COUNT(*) FROM comment WHERE feedback_id NOT IN (SELECT id FROM feedback)'),
    searchRows: measure('SELECT COUNT(*) FROM feedback_search_docsize'),
    searchMatches: measure("SELECT COUNT(*) FROM feedback_search WHERE feedback_search MATCH 'the'"),
    databaseMegabytes: Math.round((measure('PRAGMA page_count') * pageSize) / 1e6),
    freeMegabytes: Math.round((measure('PRAGMA freelist_count') * pageSize) / 1e6),
    liveReportsHash: hashRows(db, 'SELECT * FROM feedback WHERE deleted_at IS NULL ORDER BY seq'),
    liveAttachmentsHash: hashRows(
      db,
      'SELECT * FROM attachment WHERE feedback_id IN (SELECT id FROM feedback WHERE deleted_at IS NULL) ORDER BY id',
    ),
    liveCommentsHash: hashRows(
      db,
      'SELECT * FROM comment WHERE feedback_id IN (SELECT id FROM feedback WHERE deleted_at IS NULL) ORDER BY id',
    ),
  };
};

const withBucket = async <T>(use: (bucket: R2Bucket) => Promise<T>) => {
  const { env, dispose } = await getPlatformProxy<Env>({ persist: { path: path.join(copyPath, 'v3') } });
  try {
    return await use(env.ATTACHMENTS);
  } finally {
    await dispose();
  }
};

const countStored = async (bucket: R2Bucket, keys: string[]) => {
  let stored = 0;
  for (const key of keys) {
    stored += (await bucket.head(key)) ? 1 : 0;
  }
  return stored;
};

const purgeAll = async () => {
  const worker = await startScaleWorker(copyPath);
  try {
    const runs = [];
    for (;;) {
      const startedAt = performance.now();
      const response = await worker.fetch('http://localhost/v1/purge', { method: 'POST' });
      if (!response.ok) {
        throw new Error(`Run ${runs.length + 1} answered ${response.status}: ${await response.text()}`);
      }

      const run = {
        ms: performance.now() - startedAt,
        rowsRead: Number(response.headers.get('x-rows-read')),
        rowsWritten: Number(response.headers.get('x-rows-written')),
        roundTrips: Number(response.headers.get('x-round-trips')),
      };
      if (run.rowsWritten === 0) {
        return { runs, idle: run };
      }

      runs.push(run);
    }
  } finally {
    await worker.dispose();
  }
};

try {
  console.log(`marked ${copy.withDatabase(markDeleted)} live reports as deleted`);

  const { purged, kept } = copy.withDatabase((db) => ({
    purged: getObjectKeys(db, purgeableSql).flatMap((rows) => rows.map(({ key }) => key)),
    kept: getObjectKeys(db, 'SELECT id FROM feedback WHERE deleted_at IS NULL').flatMap((rows) =>
      rows.slice(0, keptObjectsPerKind).map(({ key }) => key),
    ),
  }));
  await withBucket(async (bucket) => {
    for (const key of [...purged, ...kept]) {
      await bucket.put(key, 'x');
    }
  });

  const before = copy.withDatabase(summarize);
  const { runs, idle } = await purgeAll();
  const after = copy.withDatabase(summarize);
  const [purgedLeft, keptLeft] = await withBucket(async (bucket) => [
    await countStored(bucket, purged),
    await countStored(bucket, kept),
  ]);

  console.table({ before, after });
  console.table({
    purgedObjects: { before: purged.length, after: purgedLeft },
    liveObjectsChecked: { before: kept.length, after: keptLeft },
  });
  const times = runs.map(({ ms }) => ms).toSorted((a, b) => a - b);
  console.table({
    runs: runs.length,
    medianMs: Math.round(times[Math.floor(times.length / 2)]),
    slowestMs: Math.round(times.at(-1) ?? 0),
    rowsReadPerRun: `${Math.min(...runs.map(({ rowsRead }) => rowsRead))} to ${Math.max(...runs.map(({ rowsRead }) => rowsRead))}`,
    roundTripsPerRun: Math.max(...runs.map(({ roundTrips }) => roundTrips)),
    idleRowsRead: idle.rowsRead,
  });
} finally {
  copy.remove();
}
