import {
  AttachmentType,
  Category,
  CloseReason,
  CommentAuthorType,
  FeedbackOrder,
  FeedbackStatus,
  UserRole,
} from '@futo-org/feedback-sdk';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { Constants } from './constants.js';
import { ApiKeyRepository } from './repositories/api-key.repository.js';
import { CommentRepository } from './repositories/comment.repository.js';
import { DatabaseRepository } from './repositories/database.repository.js';
import { FeedbackRepository } from './repositories/feedback.repository.js';
import { SessionRepository } from './repositories/session.repository.js';
import { searchIndexSql } from './schema/search-index.js';
import { replayMigrations } from './test/migrations.js';
import { getPlan, getSlowSteps } from './test/query-plan.js';
import { resetFeedback } from './test/triage.js';

const id = '019a4a1c-0000-7000-8000-000000000001';
const now = '2026-11-02T08:15:00.000Z';
const version = { id, updateSeq: 1 };

const report = {
  id,
  project: 'immich',
  kind: 'datetime',
  category: Category.Bug,
  title: 'Upload stalls',
  description: 'The upload stops at 99%.',
  appVersion: null,
  platform: null,
  contactEmail: null,
  traceId: null,
  clientIp: '192.0.2.1',
  status: FeedbackStatus.Open,
  createdAt: now,
  updatedAt: now,
  attachments: [
    {
      id: '019a4a1c-0000-7000-8000-000000000002',
      feedbackId: id,
      fileName: 'a.png',
      contentType: AttachmentType.Png,
      size: 1,
      createdAt: now,
    },
  ],
};

const values = {
  project: 'immich',
  kind: 'datetime',
  category: Category.Bug,
  status: FeedbackStatus.Closed,
  closeReason: CloseReason.Resolved,
  query: 'upload stalls',
};

type Name = keyof typeof values;

const names = Object.keys(values) as Name[];

const filters = Array.from({ length: 2 ** names.length }, (_, mask) =>
  names.filter((_, position) => mask & (1 << position)),
);

const cursors = {
  [FeedbackOrder.Newest]: { order: FeedbackOrder.Newest, seq: 10 },
  [FeedbackOrder.Updated]: { order: FeedbackOrder.Updated, seq: 10 },
} as const;

const isUnindexed = (filter: Name[], order: FeedbackOrder) =>
  filter.length === 0 || (order === FeedbackOrder.Updated && filter.every((name) => name === 'query'));

const searches = Object.values(FeedbackOrder).flatMap((order) =>
  filters.flatMap((filter) =>
    [undefined, cursors[order]].map((cursor) => ({
      isOrderWalk: !cursor && isUnindexed(filter, order),
      name: `${filter.join(' + ') || 'everything'} by ${order}${cursor ? ' after a cursor' : ''}`,
      search: {
        filter: Object.fromEntries(filter.map((name) => [name, values[name]])),
        order,
        cursor,
        limit: 51,
      },
    })),
  ),
);

const statements: [name: string, query: Parameters<typeof getPlan>[0]][] = [
  ['create', (db) => new FeedbackRepository(db).create([report])],
  ['get', (db) => new FeedbackRepository(db).get(id)],
  ['get attachments', (db) => new FeedbackRepository(db).getAttachments(id)],
  ['get one attachment', (db) => new FeedbackRepository(db).getAttachment(id, report.attachments[0].id)],
  ['update', (db) => new FeedbackRepository(db).update(version, { status: FeedbackStatus.Closed, updatedAt: now })],
  ['update the read marker', (db) => new FeedbackRepository(db).updateReadAt(version, now)],
  ['delete', (db) => new FeedbackRepository(db).delete([id], now)],
  ['count open reports', (db) => new FeedbackRepository(db).countOpen(['immich', 'futo-notes'], 1001)],
  ['get the oldest reports from an address', (db) => new FeedbackRepository(db).getOldestFrom('192.0.2.1', 101)],
  ['get deleted reports', (db) => new FeedbackRepository(db).getDeleted({ before: now, limit: 250 })],
  ['get the attachments of many reports', (db) => new FeedbackRepository(db).getAttachmentIds([id])],
  ['purge', (db) => new FeedbackRepository(db).purge([id])],
  [
    'create a comment',
    (db) =>
      new CommentRepository(db).create({
        id,
        feedbackId: id,
        authorType: CommentAuthorType.Admin,
        authorId: 'staff-1',
        authorName: 'Avery Admin',
        body: 'Looking.',
        createdAt: now,
      }),
  ],
  [
    'create a comment with an API key',
    (db) =>
      new CommentRepository(db).create({
        id,
        feedbackId: id,
        authorType: CommentAuthorType.ApiKey,
        authorId: id,
        authorName: 'Bot',
        body: 'Looking.',
        createdAt: now,
      }),
  ],
  ['get the comments of a report', (db) => new CommentRepository(db).getAll(id)],
  ['delete a comment', (db) => new CommentRepository(db).delete(id, id)],
  [
    'create a session',
    (db) =>
      new SessionRepository(db).create({
        id,
        tokenHash: 'hash',
        userId: 'staff-1',
        name: 'Avery Admin',
        email: 'avery@futo.org',
        role: UserRole.Admin,
        createdAt: now,
        expiresAt: now,
      }),
  ],
  ['get a session', (db) => new SessionRepository(db).getByTokenHash('hash')],
  ['delete a session', (db) => new SessionRepository(db).delete(id)],
  ['delete expired sessions', (db) => new SessionRepository(db).deleteExpired(now)],
  [
    'create an API key',
    (db) =>
      new ApiKeyRepository(db).create({
        id,
        name: 'Bot',
        permissions: [],
        createdAt: now,
        createdById: 'staff-1',
        createdByName: 'Avery Admin',
        keyHash: 'hash',
      }),
  ],
  ['search API keys by id', (db) => new ApiKeyRepository(db).search({ id })],
  ['get an API key', (db) => new ApiKeyRepository(db).get(id)],
  ['get an API key by its hash', (db) => new ApiKeyRepository(db).getByKeyHash('hash')],
  ['update an API key', (db) => new ApiKeyRepository(db).update(id, { name: 'Robot' })],
  ['delete an API key', (db) => new ApiKeyRepository(db).delete(id)],
  ['get the database size', (_, database) => new DatabaseRepository(database).getSizeBytes()],
];

const addCommonReports = async () => {
  await env.DB.prepare(
    `WITH RECURSIVE number (n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM number WHERE n <= ${Constants.Search.MaxSortedMatches})
     INSERT INTO feedback (id, project, kind, category, title, description, status, close_reason, created_at, updated_at, update_seq)
     SELECT 'report-' || n, 'immich', 'datetime', 'bug', 'Upload stalls', '', 'closed', 'resolved', ?1, ?1, n FROM number`,
  )
    .bind(now)
    .run();
  await env.DB.prepare(searchIndexSql).run();
};

describe('query plans', () => {
  beforeEach(resetFeedback);

  it.each(statements)('%s reads by index', async (_, query) => {
    const plan = await getPlan(query);

    expect(getSlowSteps(plan)).toEqual([]);
  });

  it.each(searches.filter(({ isOrderWalk }) => !isOrderWalk))('$name reads by index', async ({ search }) => {
    await addCommonReports();

    const plan = await getPlan((db) => new FeedbackRepository(db).search(search));

    expect(plan).not.toEqual([]);
    expect(getSlowSteps(plan)).toEqual([]);
  });

  it.each(
    Object.values(FeedbackOrder).flatMap((order) => [
      { name: `one report by ${order}`, search: { filter: { id }, order, limit: 51 } },
      {
        name: `one report by ${order} after a cursor`,
        search: { filter: { id }, order, cursor: cursors[order], limit: 51 },
      },
      {
        name: `one report with every filter by ${order}`,
        search: { filter: { id, clientIp: '192.0.2.1', ...values }, order, limit: 51 },
      },
    ]),
  )('$name reads by its id', async ({ search }) => {
    await addCommonReports();

    const plan = await getPlan((db) => new FeedbackRepository(db).search(search));

    expect(plan).toContain('SEARCH feedback USING INDEX sqlite_autoindex_feedback_1 (id=?)');
    expect(getSlowSteps(plan)).toEqual([]);
  });

  it.each(
    searches.filter(({ search: { order, filter } }) => {
      const isTextSearch = 'query' in filter;
      return order === FeedbackOrder.Updated && (isTextSearch || Object.keys(filter).length > 1);
    }),
  )('$name reads only the matches when they are few', async ({ search }) => {
    const plan = await getPlan((db) => new FeedbackRepository(db).search(search));

    expect(plan).toContain('SEARCH feedback USING INTEGER PRIMARY KEY (rowid=?)');
    expect(getSlowSteps(plan)).toEqual(['USE TEMP B-TREE FOR ORDER BY']);
  });

  it.each(searches)('one address with $name reads by its address', async ({ search }) => {
    await addCommonReports();
    const filter = { ...search.filter, clientIp: '192.0.2.1' };

    const plan = await getPlan((db) => new FeedbackRepository(db).search({ ...search, filter }));

    expect(plan).toContainEqual(
      expect.stringContaining('SEARCH feedback USING INDEX feedback_client_ip_idx (client_ip=?'),
    );
    expect(getSlowSteps(plan)).toEqual(search.order === FeedbackOrder.Updated ? ['USE TEMP B-TREE FOR ORDER BY'] : []);
  });

  it.each([
    [FeedbackOrder.Newest, 'SCAN feedback_search'],
    [FeedbackOrder.Updated, 'SEARCH feedback USING INDEX feedback_client_ip_idx'],
  ])('a text search in one address by %s starts with %s', async (order, firstStep) => {
    await addCommonReports();
    const filter = { clientIp: '192.0.2.1', query: 'upload' };

    const plan = await getPlan((db) => new FeedbackRepository(db).search({ filter, order, limit: 51 }));

    expect(plan[0]).toContain(firstStep);
    expect(plan).toContainEqual(expect.stringContaining('SCAN feedback_search'));
    expect(plan).toContain('SEARCH feedback USING INDEX feedback_client_ip_idx (client_ip=?)');
  });

  it.each([
    ['everything', FeedbackOrder.Newest, {}, 'SCAN feedback'],
    ['everything', FeedbackOrder.Updated, {}, 'SCAN feedback USING INDEX feedback_update_seq_idx'],
    ['a query', FeedbackOrder.Updated, { query: 'upload' }, 'SCAN feedback USING INDEX feedback_update_seq_idx'],
  ])('the first page of %s by %s walks that order', async (_, order, filter, walk) => {
    await addCommonReports();

    const plan = await getPlan((db) => new FeedbackRepository(db).search({ filter, order, limit: 51 }));

    expect(getSlowSteps(plan)).toEqual([walk]);
  });

  it('the address index holds every column a filter compares', async () => {
    const { results } = await env.DB.prepare(`SELECT name FROM pragma_index_info('feedback_client_ip_idx')`).all();

    expect(results.map(({ name }) => name)).toEqual(
      expect.arrayContaining(['project', 'kind', 'category', 'status', 'close_reason']),
    );
  });

  it('the list of API keys walks the order of their ids', async () => {
    const plan = await getPlan((db) => new ApiKeyRepository(db).search({}));

    expect(getSlowSteps(plan)).toEqual(['SCAN api_key USING INDEX sqlite_autoindex_api_key_1']);
  });

  it('the count of open reports reads only the open ones of a project', async () => {
    const plan = await getPlan((db) => new FeedbackRepository(db).countOpen(['immich'], 1001));

    expect(plan).toContain('SEARCH feedback USING INDEX feedback_open_project_idx (project=?)');
  });

  it.each([
    ['feedback_update_seq_idx', cursors.updated, {}],
    ['feedback_status_update_seq_idx', undefined, { status: FeedbackStatus.Open }],
    ['feedback_close_reason_update_seq_idx', undefined, { closeReason: CloseReason.Spam }],
  ])('fails without %s', async (index, cursor, filter) => {
    await env.DB.prepare(`DROP INDEX ${index}`).run();
    try {
      const plan = await getPlan((db) =>
        new FeedbackRepository(db).search({ filter, order: FeedbackOrder.Updated, cursor, limit: 51 }),
      );

      expect(getSlowSteps(plan)).not.toEqual([]);
    } finally {
      await replayMigrations(env.DB);
    }
  });
});
