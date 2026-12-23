import { CloudflareD1Dialect } from '@immich/kysely-adapter-cloudflare';
import { CamelCasePlugin, type CompiledQuery, Kysely, SqliteAdapter } from 'kysely';
import type { DB } from './schema/index.js';

class ConcurrentAdapter extends SqliteAdapter {
  override get supportsMultipleConnections() {
    return true;
  }
}

class ConcurrentD1Dialect extends CloudflareD1Dialect {
  override createAdapter() {
    return new ConcurrentAdapter();
  }
}

export class Database extends Kysely<DB> {
  constructor(private database: D1Database) {
    super({ dialect: new ConcurrentD1Dialect({ database }), plugins: [new CamelCasePlugin()] });
  }

  batch(queries: CompiledQuery[]) {
    return this.database.batch(queries.map(({ sql, parameters }) => this.database.prepare(sql).bind(...parameters)));
  }
}

export const newDatabase = (database: D1Database) => new Database(database);
