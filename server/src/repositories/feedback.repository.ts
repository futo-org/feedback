import { FeedbackOrder, FeedbackStatus } from '@futo-org/feedback-sdk';
import { type Insertable, type Selectable, sql, type Updateable } from 'kysely';
import { Constants } from '../constants.js';
import type { Database } from '../database.js';
import type { FeedbackCursor, FeedbackFilter } from '../dtos/feedback.dto.js';
import { searchIndexSql } from '../schema/search-index.js';
import type { AttachmentTable } from '../schema/tables/attachment.table.js';
import type { FeedbackTable } from '../schema/tables/feedback.table.js';
import { toMatchQuery } from '../utils/match-query.js';

type FeedbackCreate = Omit<Insertable<FeedbackTable>, 'updateSeq'> & {
  attachments: Insertable<AttachmentTable>[];
};

type FeedbackVersion = Pick<Selectable<FeedbackTable>, 'id' | 'updateSeq'>;

type FeedbackChange = Pick<Updateable<FeedbackTable>, 'status' | 'closeReason' | 'closedAt' | 'readAt' | 'updatedAt'>;

type SearchOptions = { filter: FeedbackFilter; order: FeedbackOrder; cursor?: FeedbackCursor; limit: number };

type FeedbackPage = { filter: FeedbackFilter; seq?: number; limit: number };

const summaryColumns = [
  'feedback.seq',
  'feedback.id',
  'feedback.project',
  'feedback.kind',
  'feedback.category',
  'feedback.title',
  'feedback.description',
  'feedback.appVersion',
  'feedback.platform',
  'feedback.contactEmail',
  'feedback.traceId',
  'feedback.clientIp',
  'feedback.status',
  'feedback.closeReason',
  'feedback.closedAt',
  'feedback.readAt',
  'feedback.createdAt',
  'feedback.updatedAt',
  'feedback.updateSeq',
] as const;

const nextUpdateSeq = sql<number>`(SELECT COALESCE(MAX(update_seq), 0) + 1 FROM feedback)`;

const lastUpdateSeq = sql<number>`(SELECT MAX(update_seq) FROM feedback)`;

const attachmentCount = sql<number>`(SELECT COUNT(*) FROM attachment WHERE attachment.feedback_id = feedback.id)`;

const attachmentColumns = [
  'attachment.id',
  'attachment.fileName',
  'attachment.contentType',
  'attachment.size',
] as const;

export class FeedbackRepository {
  constructor(private db: Database) {}

  async create(reports: FeedbackCreate[]) {
    await this.db.transaction().execute(async (trx) => {
      for (const { attachments, ...feedback } of reports) {
        await trx
          .insertInto('feedback')
          .values({ ...feedback, updateSeq: nextUpdateSeq })
          .onConflict((oc) => oc.column('id').doNothing())
          .execute();
        await indexReport(feedback.id).execute(trx);
        if (attachments.length > 0) {
          await trx
            .insertInto('attachment')
            .values(attachments)
            .onConflict((oc) => oc.columns(['feedbackId', 'id']).doNothing())
            .execute();
        }
      }
    });
  }

  async search({ filter, order, cursor, limit }: SearchOptions) {
    const match = toMatchQuery(filter);
    const page = { filter, seq: cursor?.seq, limit };
    const isTextSearch = filter.query !== undefined;
    if (order === FeedbackOrder.Newest) {
      const isNarrow = filter.id !== undefined || (filter.clientIp !== undefined && !isTextSearch);
      return match === null || isNarrow ? this.searchNewest(page) : this.matchNewest(match, page);
    }

    const isNarrow = filter.id !== undefined || filter.clientIp !== undefined;
    const hasOwnIndex = !isTextSearch && Object.values(filter).filter(Boolean).length < 2;
    return match === null || isNarrow || hasOwnIndex || (await this.hasManyMatches(match))
      ? this.searchUpdated(page)
      : this.matchUpdated(match, page);
  }

  countOpen(projectIds: string[], limit: number) {
    return this.db
      .selectFrom(sql<{ value: string }>`json_each(${JSON.stringify(projectIds)})`.as('listed'))
      .select((eb) => [
        'listed.value as project',
        eb
          .selectFrom((eb) =>
            eb
              .selectFrom('feedback')
              .select('feedback.seq')
              .whereRef('feedback.project', '=', 'listed.value')
              .where('feedback.status', '=', sql.lit(FeedbackStatus.Open))
              .where('feedback.deletedAt', 'is', null)
              .limit(limit)
              .as('openReport'),
          )
          .select((eb) => eb.fn.countAll<number>().as('count'))
          .$asScalar()
          .$notNull()
          .as('count'),
      ])
      .execute();
  }

  get(id: string) {
    return this.db
      .selectFrom('feedback')
      .select(summaryColumns)
      .where('id', '=', id)
      .where('deletedAt', 'is', null)
      .executeTakeFirst();
  }

  getAttachments(feedbackId: string) {
    return this.db
      .selectFrom('attachment')
      .select(attachmentColumns)
      .where('feedbackId', '=', feedbackId)
      .orderBy('id', 'asc')
      .execute();
  }

  getAttachment(feedbackId: string, attachmentId: string) {
    return this.db
      .selectFrom('attachment')
      .innerJoin('feedback', 'feedback.id', 'attachment.feedbackId')
      .select(attachmentColumns)
      .where('attachment.id', '=', attachmentId)
      .where('attachment.feedbackId', '=', feedbackId)
      .where('feedback.deletedAt', 'is', null)
      .executeTakeFirst();
  }

  async update({ id, updateSeq }: FeedbackVersion, change: FeedbackChange) {
    const update = this.db
      .updateTable('feedback')
      .set({ ...change, updateSeq: nextUpdateSeq })
      .where('id', '=', id)
      .where('updateSeq', '=', updateSeq)
      .where('deletedAt', 'is', null)
      .returning('id');
    const [{ results }] = await this.db.batch([update.compile(), indexReport(id).compile(this.db)]);
    return results.length > 0 ? this.get(id) : undefined;
  }

  updateReadAt({ id, updateSeq }: FeedbackVersion, readAt: string | null) {
    return this.db
      .updateTable('feedback')
      .set({ readAt })
      .where('id', '=', id)
      .where('updateSeq', '=', updateSeq)
      .where('deletedAt', 'is', null)
      .returning(summaryColumns)
      .executeTakeFirst();
  }

  getOldestFrom(clientIp: string, limit: number) {
    return this.getLiveFrom(clientIp).select('id').orderBy('seq', 'asc').limit(limit).execute();
  }

  async delete(ids: string[], deletedAt: string) {
    await this.db.transaction().execute(async (trx) => {
      await trx
        .updateTable('feedback')
        .from(sql<{ key: number; value: string }>`json_each(${JSON.stringify(ids)})`.as('listed'))
        .set({ deletedAt, updatedAt: deletedAt, updateSeq: sql`${nextUpdateSeq} + listed.key` })
        .whereRef('feedback.id', '=', 'listed.value')
        .where('feedback.deletedAt', 'is', null)
        .execute();
      await deleteSearchRows(ids).execute(trx);
    });
  }

  getDeleted({ before, limit }: { before: string; limit: number }) {
    return this.db
      .selectFrom('feedback')
      .select(['id', 'kind'])
      .where('deletedAt', '<', before)
      .where('updateSeq', '<', lastUpdateSeq)
      .orderBy('deletedAt', 'asc')
      .limit(limit)
      .execute();
  }

  getAttachmentIds(feedbackIds: string[]) {
    return this.db
      .selectFrom('attachment')
      .select(['feedbackId', 'id'])
      .where(isListed('feedbackId', feedbackIds))
      .execute();
  }

  async purge(ids: string[]) {
    await this.db.transaction().execute(async (trx) => {
      await trx.deleteFrom('attachment').where(isListed('feedbackId', ids)).execute();
      await deleteSearchRows(ids).execute(trx);
      await trx.deleteFrom('feedback').where(isListed('id', ids)).execute();
    });
  }

  private searchNewest({ filter, seq, limit }: FeedbackPage) {
    return this.selectReports(filter)
      .where((eb) => (seq === undefined ? eb.and([]) : eb('feedback.seq', '<', seq)))
      .orderBy('feedback.seq', 'desc')
      .limit(limit)
      .execute();
  }

  private matchNewest(match: string, { filter, seq, limit }: FeedbackPage) {
    return this.selectMatches(match)
      .where(this.isFrom(filter.clientIp))
      .where((eb) => (seq === undefined ? eb.and([]) : eb('feedbackSearch.rowid', '<', seq)))
      .orderBy('feedbackSearch.rowid', 'desc')
      .limit(limit)
      .execute();
  }

  private matchUpdated(match: string, { seq, limit }: FeedbackPage) {
    return this.selectMatches(match)
      .where((eb) => (seq === undefined ? eb.and([]) : eb('feedback.updateSeq', '>', seq)))
      .orderBy('feedback.updateSeq', 'asc')
      .limit(limit)
      .execute();
  }

  private selectMatches(match: string) {
    return this.db
      .selectFrom('feedbackSearch')
      .crossJoin('feedback')
      .select([...summaryColumns, attachmentCount.as('attachmentCount')])
      .where(isMatch(match))
      .whereRef('feedback.seq', '=', 'feedbackSearch.rowid')
      .where('feedback.deletedAt', 'is', null);
  }

  private async hasManyMatches(match: string) {
    const { MaxSortedMatches } = Constants.Search;
    const matches = this.getMatches(match).limit(MaxSortedMatches + 1);
    const { count } = await this.db
      .selectFrom(matches.as('match'))
      .select((eb) => eb.fn.countAll<number>().as('count'))
      .executeTakeFirstOrThrow();
    return count > MaxSortedMatches;
  }

  private searchUpdated({ filter, seq, limit }: FeedbackPage) {
    return this.selectReports(filter)
      .where((eb) => (seq === undefined ? eb.and([]) : eb('feedback.updateSeq', '>', seq)))
      .orderBy('feedback.updateSeq', 'asc')
      .limit(limit)
      .execute();
  }

  private selectReports({ query, id, clientIp, ...columns }: FeedbackFilter) {
    const match = toMatchQuery({ query });
    return this.db
      .selectFrom('feedback')
      .select([...summaryColumns, attachmentCount.as('attachmentCount')])
      .where('feedback.deletedAt', 'is', null)
      .where((eb) => (id === undefined ? eb.and([]) : eb('feedback.id', '=', id)))
      .where((eb) =>
        clientIp === undefined
          ? eb.and(columns)
          : eb.and([eb('feedback.clientIp', '=', clientIp), ...withoutOwnIndex(columns)]),
      )
      .where((eb) => (match === null ? eb.and([]) : eb(sql`+feedback.seq`, 'in', this.getMatches(match, clientIp))));
  }

  private getMatches(match: string, clientIp?: string) {
    return this.db
      .selectFrom('feedbackSearch')
      .select('feedbackSearch.rowid')
      .where(isMatch(match))
      .where(this.isFrom(clientIp));
  }

  private isFrom(clientIp?: string) {
    return clientIp === undefined
      ? sql<boolean>`TRUE`
      : sql<boolean>`+feedback_search.rowid IN ${this.getLiveFrom(clientIp).select('seq')}`;
  }

  private getLiveFrom(clientIp: string) {
    return this.db.selectFrom('feedback').where('clientIp', '=', clientIp).where('deletedAt', 'is', null);
  }
}

const isMatch = (match: string) => sql<boolean>`feedback_search MATCH ${match}`;

const withoutOwnIndex = (columns: Record<string, string | undefined>) =>
  Object.entries(columns)
    .filter(([, value]) => value !== undefined)
    .map(([column, value]) => sql<boolean>`+${sql.ref(`feedback.${column}`)} = ${value}`);

const isListed = (column: string, ids: string[]) =>
  sql<boolean>`${sql.ref(column)} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`;

const indexReport = (id: string) => sql`${sql.raw(searchIndexSql)} AND id = ${id}`;

const deleteSearchRows = (ids: string[]) =>
  sql`DELETE FROM feedback_search WHERE rowid IN (SELECT seq FROM feedback WHERE ${isListed('id', ids)})`;
