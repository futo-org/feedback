import type { ApiKeySearchQueryDto, Permission } from '@futo-org/feedback-sdk';
import type { Kysely, Selectable } from 'kysely';
import type { ApiKey } from '../dtos/api-key.dto.js';
import type { DB } from '../schema/index.js';
import type { ApiKeyTable } from '../schema/tables/api-key.table.js';

type ApiKeyCreate = ApiKey & { keyHash: string };

type ApiKeyUpdate = Partial<Pick<ApiKey, 'name' | 'permissions'>>;

const columns = ['id', 'name', 'permissions', 'createdAt', 'createdById', 'createdByName'] as const;

export class ApiKeyRepository {
  constructor(private db: Kysely<DB>) {}

  async create({ permissions, ...apiKey }: ApiKeyCreate) {
    await this.db
      .insertInto('apiKey')
      .values({ ...apiKey, permissions: JSON.stringify(permissions) })
      .execute();
  }

  async search(filter: ApiKeySearchQueryDto) {
    const apiKeys = await this.db
      .selectFrom('apiKey')
      .select(columns)
      .where((eb) => eb.and(filter))
      .orderBy('id')
      .execute();
    return apiKeys.map((apiKey) => toApiKey(apiKey));
  }

  async get(id: string) {
    const apiKey = await this.db.selectFrom('apiKey').select(columns).where('id', '=', id).executeTakeFirst();
    return apiKey && toApiKey(apiKey);
  }

  async getByKeyHash(keyHash: string) {
    const apiKey = await this.db.selectFrom('apiKey').select(columns).where('keyHash', '=', keyHash).executeTakeFirst();
    return apiKey && toApiKey(apiKey);
  }

  async update(id: string, { name, permissions }: ApiKeyUpdate) {
    const apiKey = await this.db
      .updateTable('apiKey')
      .set({ name, permissions: permissions && JSON.stringify(permissions) })
      .where('id', '=', id)
      .returning(columns)
      .executeTakeFirst();
    return apiKey && toApiKey(apiKey);
  }

  async delete(id: string) {
    const { numDeletedRows } = await this.db.deleteFrom('apiKey').where('id', '=', id).executeTakeFirst();
    return numDeletedRows > 0n;
  }
}

const toApiKey = ({ permissions, ...apiKey }: Pick<Selectable<ApiKeyTable>, (typeof columns)[number]>): ApiKey => ({
  ...apiKey,
  permissions: JSON.parse(permissions) as Permission[],
});
