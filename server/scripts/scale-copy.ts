import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, globSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { unstable_startWorker as startWorker } from 'wrangler';
import { persistPath, raisedApiKeyLimit } from './scale.ts';

export const createScaleCopy = () => {
  const copyPath = mkdtempSync(path.join(process.env.SCRATCH_DIR ?? tmpdir(), 'feedback-scale-'));
  const remove = () => rmSync(copyPath, { recursive: true, force: true });

  const withDatabase = <T>(use: (db: DatabaseSync) => T) => {
    const file = globSync(path.join(copyPath, 'v3/d1/miniflare-D1DatabaseObject/*.sqlite')).find(
      (name) => path.basename(name) !== 'metadata.sqlite',
    );
    if (!file) {
      throw new Error('Run seed:scale first');
    }

    const db = new DatabaseSync(file);
    try {
      return use(db);
    } finally {
      db.close();
    }
  };

  try {
    cpSync(persistPath, copyPath, { recursive: true });
    execFileSync('wrangler', ['d1', 'migrations', 'apply', 'feedback', '--local', '--persist-to', copyPath], {
      stdio: ['ignore', 'ignore', 'inherit'],
    });
  } catch (error) {
    remove();
    throw error;
  }

  return { copyPath, withDatabase, remove };
};

export const startScaleWorker = (persist: string, entrypoint = 'scripts/scale-worker.ts') =>
  startWorker({
    config: 'wrangler.jsonc',
    entrypoint,
    bindings: raisedApiKeyLimit,
    dev: { persist, server: { port: 8791 }, inspector: false, logLevel: 'error' },
  });

export const hashRows = (db: DatabaseSync, query: string) => {
  const hash = createHash('sha256');
  for (const row of db.prepare(query).iterate()) {
    hash.update(JSON.stringify(row));
  }
  return hash.digest('hex').slice(0, 16);
};
