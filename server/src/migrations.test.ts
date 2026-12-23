import { env } from 'cloudflare:workers';
import { afterEach, describe, expect, it } from 'vitest';
import { searchIndexSql } from './schema/search-index.js';
import { type D1Migration, migrations, replayMigrations } from './test/migrations.js';

const db = env.DB;
const byText = (a: string, b: string) => a.localeCompare(b);

const snapshot = async () => {
  const { results: objects } = await db
    .prepare(
      "SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name",
    )
    .all<{ type: string; name: string; sql: string }>();
  const virtualTables = objects.filter(({ sql }) => sql.startsWith('CREATE VIRTUAL TABLE')).map(({ name }) => name);
  const isShadowTable = (name: string) => virtualTables.some((virtualTable) => name.startsWith(`${virtualTable}_`));
  const tableNames = objects
    .filter((object) => object.type === 'table' && !isShadowTable(object.name))
    .map(({ name }) => name);
  const rows: Record<string, string[]> = {};
  for (const name of tableNames) {
    const { results } = await db.prepare(`SELECT * FROM "${name}"`).all();
    rows[name] = results.map((row) => JSON.stringify(row)).toSorted(byText);
  }
  return { objects, tableNames, rows };
};

const seeds: Record<string, { insert: D1PreparedStatement; remove: D1PreparedStatement }> = {
  feedback: {
    insert: db
      .prepare(
        `INSERT OR IGNORE INTO feedback
           (id, project, category, title, description, status, created_at, updated_at, update_seq)
         VALUES (?1, ?2, ?3, ?4, ?5, 'open', ?6, ?6, ?7)`,
      )
      .bind('replay-probe', 'immich', 'bug', 'Replay probe', 'Replay probe', '2026-01-01T00:00:00.000Z', 1_000_000),
    remove: db.prepare("DELETE FROM feedback WHERE id = 'replay-probe'"),
  },
  session: {
    insert: db
      .prepare(
        `INSERT OR IGNORE INTO session (id, token_hash, user_id, name, email, role, created_at, expires_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
      )
      .bind(
        'replay-probe',
        'replay-probe-hash',
        'staff-1',
        'Avery Admin',
        'avery@futo.org',
        'admin',
        '2026-01-01T00:00:00.000Z',
        '2026-01-08T00:00:00.000Z',
      ),
    remove: db.prepare("DELETE FROM session WHERE id = 'replay-probe'"),
  },
  feedback_search: {
    insert: db.prepare(searchIndexSql),
    remove: db.prepare('DELETE FROM feedback_search'),
  },
  api_key: {
    insert: db
      .prepare(
        `INSERT OR IGNORE INTO api_key (id, name, key_hash, permissions, created_at, created_by_id, created_by_name)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
      )
      .bind(
        'replay-probe',
        'Replay probe',
        'replay-probe-hash',
        '["feedback.read"]',
        '2026-01-01T00:00:00.000Z',
        'staff-1',
        'Avery Admin',
      ),
    remove: db.prepare("DELETE FROM api_key WHERE id = 'replay-probe'"),
  },
  attachment: {
    insert: db
      .prepare(
        `INSERT OR IGNORE INTO attachment (id, feedback_id, file_name, content_type, size, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
      )
      .bind('replay-probe', 'replay-probe', 'screenshot.png', 'image/png', 70, '2026-01-01T00:00:00.000Z'),
    remove: db.prepare("DELETE FROM attachment WHERE id = 'replay-probe'"),
  },
  comment: {
    insert: db
      .prepare(
        `INSERT OR IGNORE INTO comment (id, feedback_id, author_type, author_id, author_name, body, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
      )
      .bind(
        'replay-probe',
        'replay-probe',
        'admin',
        'staff-1',
        'Avery Admin',
        'Replay probe',
        '2026-01-01T00:00:00.000Z',
      ),
    remove: db.prepare("DELETE FROM comment WHERE id = 'replay-probe'"),
  },
};

const eachSeed = async (action: 'insert' | 'remove') => {
  const { tableNames } = await snapshot();
  const entries = Object.entries(seeds);
  for (const [table, statements] of action === 'insert' ? entries : entries.toReversed()) {
    if (tableNames.includes(table)) {
      await statements[action].run();
    }
  }
};

const replayOverData = async (files: D1Migration[]) => {
  await replayMigrations(db, files);
  await eachSeed('insert');
  const before = await snapshot();

  await replayMigrations(db, files);
  await replayMigrations(db, files);

  return { before, after: await snapshot() };
};

describe('migrations', () => {
  afterEach(async () => {
    await db.prepare('DROP TABLE IF EXISTS replay_probe').run();
    await eachSeed('remove');
  });

  it('seed every table the migrations create', async () => {
    await eachSeed('insert');

    const { tableNames, rows } = await snapshot();

    expect(tableNames.toSorted(byText)).toEqual(Object.keys(seeds).toSorted(byText));
    for (const table of tableNames) {
      expect(rows[table].length, `${table} must have a seed row`).toBeGreaterThan(0);
    }
  });

  it('replay over a migrated database without changing its schema or data', async () => {
    const { before, after } = await replayOverData(migrations);

    expect(after).toEqual(before);
  });

  it('hold no statement that writes rows', () => {
    const queries = migrations.flatMap((file) => file.queries);

    expect(
      queries.filter(
        (query) =>
          !/^(?:CREATE (?:VIRTUAL TABLE|TABLE|(?:UNIQUE )?INDEX) IF NOT EXISTS|ALTER TABLE \w+ ADD COLUMN) /.test(
            query,
          ),
      ),
    ).toEqual([]);
  });

  it('end a file with the column it adds', () => {
    const misplaced = migrations.filter(({ queries }) =>
      queries.slice(0, -1).some((query) => query.startsWith('ALTER TABLE')),
    );

    expect(misplaced.map(({ name }) => name)).toEqual([]);
  });

  it('catch a migration that adds rows on every replay', async () => {
    const files = [
      ...migrations,
      { name: 'create.sql', queries: ['CREATE TABLE IF NOT EXISTS replay_probe (value INTEGER)'] },
      { name: 'insert.sql', queries: ['INSERT INTO replay_probe VALUES (1)'] },
    ];

    const { before, after } = await replayOverData(files);

    expect(before.rows.replay_probe).toHaveLength(1);
    expect(after.rows.replay_probe).toHaveLength(3);
  });

  it('catch a migration that deletes existing data', async () => {
    const files = [...migrations, { name: 'delete.sql', queries: ['DELETE FROM attachment'] }];

    const { before, after } = await replayOverData(files);

    expect(before.rows.attachment).toHaveLength(1);
    expect(after.rows.attachment).toEqual([]);
  });

  it('fail on an error production does not tolerate', async () => {
    await expect(
      replayMigrations(db, [{ name: 'broken.sql', queries: ['SELECT * FROM missing_table'] }]),
    ).rejects.toThrow('broken.sql failed');
  });
});
