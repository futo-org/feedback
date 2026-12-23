import type { Insertable, Kysely } from 'kysely';
import type { DB } from '../schema/index.js';
import type { SessionTable } from '../schema/tables/session.table.js';

export class SessionRepository {
  constructor(private db: Kysely<DB>) {}

  async create(session: Insertable<SessionTable>) {
    await this.db.insertInto('session').values(session).execute();
  }

  getByTokenHash(tokenHash: string) {
    return this.db.selectFrom('session').selectAll().where('tokenHash', '=', tokenHash).executeTakeFirst();
  }

  async delete(id: string) {
    await this.db.deleteFrom('session').where('id', '=', id).execute();
  }

  async deleteExpired(now: string) {
    await this.db.deleteFrom('session').where('expiresAt', '<=', now).execute();
  }
}
