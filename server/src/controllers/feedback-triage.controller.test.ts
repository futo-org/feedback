import {
  Category,
  type FeedbackResponseDto,
  type FeedbackSearchResponseDto,
  FeedbackStatus,
  type FeedbackSummaryResponseDto,
  Permission,
  Platform,
} from '@futo-org/feedback-sdk';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommentRepository } from '../repositories/comment.repository.js';
import { dateTimeDataStub, expectValidationError, isoUtcMillis, newClientIp } from '../test/helpers.js';
import {
  addComment,
  anonymous,
  type Caller,
  countSearchEntries,
  createComment,
  deleteApiKey,
  deleteComment,
  deleteFeedback,
  deleteFeedbackFrom,
  getDeletedInOrder,
  getFeedback,
  newApiKey,
  resetFeedback,
  searchFeedback,
  signInAdmin,
  statusOf,
  storeReport,
  storeReports,
  submitFeedback,
  updateFeedback,
  withKey,
} from '../test/triage.js';

const readSearch = async (response: Response) => {
  expect(response.status).toBe(200);
  return response.json<FeedbackSearchResponseDto>();
};

const searchIds = async (caller: Caller, params: Record<string, string> = {}) => {
  const { items } = await readSearch(await searchFeedback(caller, params));
  return items.map(({ id }) => id);
};

const closeAs = (closeReason: string) => ({ status: 'closed', closeReason });

const expectNotFound = async (response: Response) => {
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ message: 'Feedback not found' });
};

describe('feedback triage', () => {
  let admin: Caller;

  beforeEach(async () => {
    await resetFeedback();
    admin = await signInAdmin();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('responses', () => {
    const submitted = {
      project: 'immich',
      category: 'bug',
      title: 'Upload fails',
      description: 'The upload button does nothing.',
      appVersion: '2.4.0',
      platform: 'android',
      contactEmail: 'user@example.com',
      traceId: 'trace-123',
      kind: 'datetime',
      data: dateTimeDataStub,
    };

    type Visible = Pick<FeedbackSummaryResponseDto, 'contactEmail' | 'clientIp'>;

    const nothing = { contactEmail: null, clientIp: null };
    let clientIp: string;
    let everything: Visible;

    beforeEach(() => {
      clientIp = newClientIp();
      everything = { contactEmail: 'user@example.com', clientIp };
    });

    const newBase = (id: string, visible: Visible): Omit<FeedbackSummaryResponseDto, 'attachmentCount'> => ({
      id,
      project: 'immich',
      kind: 'datetime',
      category: Category.Bug,
      title: 'Upload fails',
      description: 'The upload button does nothing.',
      appVersion: '2.4.0',
      platform: Platform.Android,
      ...visible,
      traceId: 'trace-123',
      status: FeedbackStatus.Open,
      closeReason: null,
      closedAt: null,
      isRead: false,
      createdAt: expect.stringMatching(isoUtcMillis),
      updatedAt: expect.stringMatching(isoUtcMillis),
    });

    const newSummary = (id: string, visible: Visible): FeedbackSummaryResponseDto => ({
      ...newBase(id, visible),
      attachmentCount: 0,
    });

    const newDetail = (id: string, visible: Visible): FeedbackResponseDto => ({
      ...newBase(id, visible),
      data: dateTimeDataStub,
      attachments: [],
      comments: [],
    });

    it('lists every field except data', async () => {
      const id = await submitFeedback({ ...submitted, ip: clientIp });

      expect(await readSearch(await searchFeedback(admin))).toEqual({
        items: [newSummary(id, everything)],
        nextCursor: expect.any(String),
        hasMore: false,
      });
    });

    it('returns one report with its parsed data', async () => {
      const id = await submitFeedback({ ...submitted, ip: clientIp });

      const response = await getFeedback(admin, id);

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual(newDetail(id, everything));
    });

    it('returns null data for a report without a kind', async () => {
      const id = await submitFeedback();

      const response = await getFeedback(admin, id);

      expect(await response.json()).toMatchObject({ kind: null, data: null });
    });

    it('returns null data and logs when the data object is missing', async () => {
      const logError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const id = await submitFeedback({ ...submitted, ip: clientIp });
      await env.ATTACHMENTS.delete(`feedback/${id}/data.json`);

      const response = await getFeedback(admin, id);

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ kind: 'datetime', data: null });
      expect(logError).toHaveBeenCalledWith(`Missing object: feedback/${id}/data.json`);
    });

    it('returns the data of an updated report', async () => {
      const id = await submitFeedback({ ...submitted, ip: clientIp });

      const response = await updateFeedback(admin, id, closeAs('spam'));

      expect(await response.json()).toMatchObject({ closeReason: 'spam', data: dateTimeDataStub });
    });

    it('hides the contact email and address from a key without their permissions', async () => {
      const id = await submitFeedback({ ...submitted, ip: clientIp });
      const { secret } = await newApiKey(admin, [Permission.FeedbackRead, Permission.FeedbackUpdate]);
      const caller = withKey(secret);

      const { items } = await readSearch(await searchFeedback(caller));
      const detail = await getFeedback(caller, id);
      const updated = await updateFeedback(caller, id, closeAs('spam'));

      expect(items).toEqual([newSummary(id, nothing)]);
      expect(await detail.json()).toEqual(newDetail(id, nothing));
      expect(await updated.json()).toMatchObject({ ...nothing, closeReason: 'spam' });
    });

    it('shows the address and no contact email to a key with ip.read', async () => {
      const id = await submitFeedback({ ...submitted, ip: clientIp });
      const visible = { contactEmail: null, clientIp };
      const { secret } = await newApiKey(admin, [
        Permission.FeedbackRead,
        Permission.FeedbackUpdate,
        Permission.IpRead,
      ]);
      const caller = withKey(secret);

      const { items } = await readSearch(await searchFeedback(caller));
      const detail = await getFeedback(caller, id);
      const updated = await updateFeedback(caller, id, closeAs('spam'));

      expect(items).toEqual([newSummary(id, visible)]);
      expect(await detail.json()).toEqual(newDetail(id, visible));
      expect(await updated.json()).toMatchObject({ ...visible, closeReason: 'spam' });
    });

    it('shows the contact email to a key with contact.read', async () => {
      const id = await submitFeedback({ ...submitted, ip: clientIp });
      const { secret } = await newApiKey(admin, [Permission.FeedbackRead, Permission.ContactRead]);
      const caller = withKey(secret);

      const { items } = await readSearch(await searchFeedback(caller));
      const detail = await getFeedback(caller, id);

      expect(items).toEqual([newSummary(id, { ...everything, clientIp: null })]);
      expect(await detail.json()).toMatchObject({ contactEmail: 'user@example.com', clientIp: null });
    });

    it('returns 404 for an unknown report', async () => {
      await expectNotFound(await getFeedback(admin, 'missing'));
    });
  });

  describe('GET /v1/feedback filters', () => {
    let ids: Record<'bug' | 'feature' | 'notes' | 'resolved' | 'spam', string>;

    beforeEach(async () => {
      ids = {
        bug: await submitFeedback({ category: 'bug' }),
        feature: await submitFeedback({ category: 'feature', kind: 'datetime', data: dateTimeDataStub }),
        notes: await submitFeedback({ project: 'futo-notes', category: 'question' }),
        resolved: await submitFeedback({ category: 'other' }),
        spam: await submitFeedback({ category: 'other' }),
      };
      await updateFeedback(admin, ids.resolved, closeAs('resolved'));
      await updateFeedback(admin, ids.spam, closeAs('spam'));
    });

    it.each([
      [{ project: 'futo-notes' }, ['notes']],
      [{ project: 'immich' }, ['spam', 'resolved', 'feature', 'bug']],
      [{ kind: 'datetime' }, ['feature']],
      [{ category: 'feature' }, ['feature']],
      [{ category: 'other' }, ['spam', 'resolved']],
      [{ status: 'closed' }, ['spam', 'resolved']],
      [{ closeReason: 'spam' }, ['spam']],
      [{ closeReason: 'resolved' }, ['resolved']],
      [{ closeReason: 'duplicate' }, []],
      [{ status: 'closed', closeReason: 'spam' }, ['spam']],
      [{ status: 'open', closeReason: 'spam' }, []],
      [{ closeReason: 'spam', order: 'updated' }, ['spam']],
      [{ status: 'open' }, ['notes', 'feature', 'bug']],
      [{ project: 'immich', category: 'other', closeReason: 'spam' }, ['spam']],
      [{ project: 'unknown' }, []],
    ] as const)('filters by %o', async (params, expected) => {
      expect(await searchIds(admin, params)).toEqual(expected.map((name) => ids[name]));
    });

    describe.each(['newest', 'updated'])('id in %s order', (order) => {
      it('returns only that report', async () => {
        expect(await searchIds(admin, { id: ids.notes, order })).toEqual([ids.notes]);
      });

      it('returns the report when every other filter matches it', async () => {
        const params = { id: ids.feature, project: 'immich', kind: 'datetime', category: 'feature', status: 'open' };

        expect(await searchIds(admin, { ...params, query: 'upload', order })).toEqual([ids.feature]);
      });

      it.each<Record<string, string>>([{ status: 'closed' }, { closeReason: 'spam' }, { query: 'zeppelin' }])(
        'returns nothing when the report does not match %o',
        async (params) => {
          expect(await searchIds(admin, { ...params, id: ids.bug, order })).toEqual([]);
        },
      );

      it('returns nothing after the cursor of that report', async () => {
        const { nextCursor } = await readSearch(await searchFeedback(admin, { id: ids.notes, order }));

        expect(await searchIds(admin, { id: ids.notes, order, cursor: nextCursor ?? '' })).toEqual([]);
      });

      it('returns nothing for a deleted report', async () => {
        await deleteFeedback(admin, ids.notes);

        expect(await searchIds(admin, { id: ids.notes, order })).toEqual([]);
      });

      it('returns nothing for an unknown id', async () => {
        expect(await searchIds(admin, { id: 'missing', order })).toEqual([]);
      });
    });

    describe.each(['newest', 'updated'])('address in %s order', (order) => {
      const clientIp = '2001:db8::7';
      let sent: Record<'first' | 'second' | 'spam', string>;

      beforeEach(async () => {
        sent = {
          first: await storeReport({ clientIp, title: 'Zeppelin' }),
          second: await storeReport({ clientIp, project: 'futo-notes', category: Category.Question }),
          spam: await storeReport({ clientIp }),
        };
        await storeReport({ clientIp: '2001:db8::77' });
        await storeReport({ clientIp: null });
        await updateFeedback(admin, sent.spam, closeAs('spam'));
      });

      const inOrder = (names: (keyof typeof sent)[]) => {
        const expected = names.map((name) => sent[name]);
        return order === 'newest' ? expected.toReversed() : expected;
      };

      it('returns only the reports from exactly that address', async () => {
        expect(await searchIds(admin, { clientIp, order })).toEqual(inOrder(['first', 'second', 'spam']));
      });

      it.each<[Record<string, string>, (keyof typeof sent)[]]>([
        [{ status: 'open' }, ['first', 'second']],
        [{ project: 'futo-notes' }, ['second']],
        [{ project: 'immich', category: 'bug' }, ['first', 'spam']],
        [{ query: 'zeppelin' }, ['first']],
        [{ closeReason: 'spam' }, ['spam']],
        [{ query: 'upload', closeReason: 'spam' }, ['spam']],
        [{ query: 'zeppelin', closeReason: 'spam' }, []],
      ])('combines with %o', async (params, expected) => {
        expect(await searchIds(admin, { ...params, clientIp, order })).toEqual(inOrder(expected));
      });

      it('continues after a cursor', async () => {
        const { items, nextCursor } = await readSearch(await searchFeedback(admin, { clientIp, order, limit: '2' }));

        const rest = await searchIds(admin, { clientIp, order, cursor: nextCursor ?? '' });

        expect([...items.map(({ id }) => id), ...rest]).toEqual(inOrder(['first', 'second', 'spam']));
      });

      it('returns nothing for a deleted report', async () => {
        await deleteFeedback(admin, sent.second);

        expect(await searchIds(admin, { clientIp, order })).toEqual(inOrder(['first', 'spam']));
      });
    });

    it.each<Record<string, string>>([
      { id: '' },
      { clientIp: '' },
      { clientIp: '192.0.2' },
      { clientIp: '192.0.2.0/24' },
      { clientIp: '2001:db8::/32' },
      { clientIp: 'unknown' },
      { category: 'unknown' },
      { status: 'spam' },
      { closeReason: 'closed' },
      { order: 'oldest' },
      { unknown: 'value' },
      { query: ' ' },
      { query: 'a-'.repeat(11) },
    ])('rejects %o', async (params) => {
      const [path] = Object.keys(params);
      await expectValidationError(await searchFeedback(admin, params), path);
    });
  });

  describe('GET /v1/feedback search', () => {
    let thumbnailId: string;
    let zeppelinId: string;

    beforeEach(async () => {
      thumbnailId = await submitFeedback({ title: 'Thumbnail flicker', description: 'Grid redraws twice.' });
      zeppelinId = await submitFeedback({ title: 'Map crash', description: 'Crashes beside the zeppelin hangar.' });
    });

    it('finds a report by a title word', async () => {
      expect(await searchIds(admin, { query: 'thumbnail' })).toEqual([thumbnailId]);
    });

    it('finds a report by a description word', async () => {
      expect(await searchIds(admin, { query: 'zeppelin' })).toEqual([zeppelinId]);
    });

    it('requires every word', async () => {
      expect(await searchIds(admin, { query: 'zeppelin hangar' })).toEqual([zeppelinId]);
      expect(await searchIds(admin, { query: 'zeppelin thumbnail' })).toEqual([]);
    });

    it('combines with filters', async () => {
      await updateFeedback(admin, zeppelinId, closeAs('duplicate'));

      expect(await searchIds(admin, { query: 'zeppelin', status: 'open' })).toEqual([]);
      expect(await searchIds(admin, { query: 'zeppelin', status: 'closed' })).toEqual([zeppelinId]);
      expect(await searchIds(admin, { query: 'zeppelin', closeReason: 'duplicate' })).toEqual([zeppelinId]);
      expect(await searchIds(admin, { query: 'zeppelin', closeReason: 'spam' })).toEqual([]);
    });

    it('ignores deleted reports', async () => {
      await deleteFeedback(admin, zeppelinId);

      expect(await searchIds(admin, { query: 'zeppelin' })).toEqual([]);
    });

    it.each(['"', '*', 'NEAR(', 'title:', 'AND', 'zeppelin OR thumbnail', 'description:zeppelin', 'zep*', '""""'])(
      'treats %j as plain words',
      async (query) => {
        expect(await searchIds(admin, { query })).toEqual([]);
      },
    );

    it.each(['"zeppelin', 'zeppelin"', 'zeppelin*', '(zeppelin)', 'zeppelin:', 'ZEPPELIN'])(
      'finds the word inside %j',
      async (query) => {
        expect(await searchIds(admin, { query })).toEqual([zeppelinId]);
      },
    );

    it('separates words at a NUL character', async () => {
      expect(await searchIds(admin, { query: 'zeppelin\0hangar' })).toEqual([zeppelinId]);
      expect(await searchIds(admin, { query: 'zeppelin\0thumbnail' })).toEqual([]);
    });

    it('finds nothing for a query of NUL characters', async () => {
      expect(await searchIds(admin, { query: '\0\0' })).toEqual([]);
    });
  });

  describe('GET /v1/feedback paging', () => {
    const submitMany = async (count: number) => {
      const ids: string[] = [];
      for (let index = 0; index < count; index++) {
        ids.push(await submitFeedback({ title: `Report ${index}` }));
      }
      return ids;
    };

    const walk = async (params: Record<string, string>) => {
      const pages: FeedbackSearchResponseDto[] = [];
      let cursor: string | null = null;
      do {
        const page: FeedbackSearchResponseDto = await readSearch(
          await searchFeedback(admin, cursor ? { ...params, cursor } : params),
        );
        pages.push(page);
        cursor = page.hasMore ? page.nextCursor : null;
      } while (cursor);
      return pages;
    };

    it('walks every report once, newest first', async () => {
      const ids = await submitMany(7);

      const pages = await walk({ limit: '3' });

      expect(pages.map(({ items }) => items.length)).toEqual([3, 3, 1]);
      expect(pages.map(({ hasMore }) => hasMore)).toEqual([true, true, false]);
      expect(pages.flatMap(({ items }) => items.map(({ id }) => id))).toEqual(ids.toReversed());
    });

    it('echoes the cursor on an empty page', async () => {
      await submitMany(2);
      const pages = await walk({ limit: '2' });
      expect(pages.map(({ items, hasMore }) => [items.length, hasMore])).toEqual([[2, false]]);
      const [{ nextCursor }] = pages;

      const page = await readSearch(await searchFeedback(admin, { limit: '2', cursor: nextCursor ?? '' }));

      expect(page).toEqual({ items: [], nextCursor, hasMore: false });
    });

    it('returns no cursor for an empty first page', async () => {
      expect(await readSearch(await searchFeedback(admin))).toEqual({ items: [], nextCursor: null, hasMore: false });
    });

    it('polls changes in change order, each exactly once', async () => {
      const [first, second, third] = await submitMany(3);
      const pages = await walk({ order: 'updated', limit: '2' });
      expect(pages.flatMap(({ items }) => items.map(({ id }) => id))).toEqual([first, second, third]);
      const cursor = pages.at(-1)?.nextCursor ?? '';

      const idle = await readSearch(await searchFeedback(admin, { order: 'updated', cursor }));
      expect(idle).toEqual({ items: [], nextCursor: cursor, hasMore: false });

      const fourth = await submitFeedback();
      await updateFeedback(admin, first, closeAs('resolved'));

      const changes = await readSearch(await searchFeedback(admin, { order: 'updated', cursor }));
      expect(changes.items.map(({ id }) => id)).toEqual([fourth, first]);
      expect(changes.items[1]).toMatchObject({ status: 'closed' });
      expect(changes.hasMore).toBe(false);

      const after = await readSearch(
        await searchFeedback(admin, { order: 'updated', cursor: changes.nextCursor ?? '' }),
      );
      expect(after).toEqual({ items: [], nextCursor: changes.nextCursor, hasMore: false });
    });

    it.each([
      ['newest', 'updated'],
      ['updated', 'newest'],
    ])('rejects a %s cursor for the %s order', async (from, to) => {
      await submitMany(2);
      const { nextCursor } = await readSearch(await searchFeedback(admin, { order: from, limit: '1' }));

      await expectValidationError(await searchFeedback(admin, { order: to, cursor: nextCursor ?? '' }), 'cursor');
    });

    it.each(['garbage', btoa('{"order":"newest"}'), btoa('[]'), '%%%'])('rejects the cursor %j', async (cursor) => {
      await expectValidationError(await searchFeedback(admin, { cursor }), 'cursor');
    });

    it.each(['0', '101', '-1', '1.5', 'ten', ''])('rejects limit %j', async (limit) => {
      await expectValidationError(await searchFeedback(admin, { limit }), 'limit');
    });

    it('accepts limits 1 and 100 and defaults to 50', async () => {
      await submitMany(101);

      const one = await readSearch(await searchFeedback(admin, { limit: '1' }));
      const hundred = await readSearch(await searchFeedback(admin, { limit: '100' }));
      const fallback = await readSearch(await searchFeedback(admin));

      expect([one, hundred, fallback].map(({ items, hasMore }) => [items.length, hasMore])).toEqual([
        [1, true],
        [100, true],
        [50, true],
      ]);
    });
  });

  describe('PATCH /v1/feedback/:id', () => {
    const at = (time: string) => vi.setSystemTime(new Date(time));

    const patch = async (id: string, body: unknown) => {
      const response = await updateFeedback(admin, id, body);
      expect(response.status).toBe(200);
      return response.json<FeedbackResponseDto>();
    };

    let id: string;

    beforeEach(async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      at('2026-12-01T10:00:00.000Z');
      id = await submitFeedback();
    });

    it('closes a report with a reason', async () => {
      at('2026-12-02T10:00:00.000Z');

      expect(await patch(id, closeAs('resolved'))).toMatchObject({
        status: 'closed',
        closeReason: 'resolved',
        closedAt: '2026-12-02T10:00:00.000Z',
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-02T10:00:00.000Z',
      });
    });

    it.each(['resolved', 'not-planned', 'duplicate', 'spam'])('closes a report as %s', async (reason) => {
      expect(await patch(id, closeAs(reason))).toMatchObject({
        status: 'closed',
        closeReason: reason,
        closedAt: '2026-12-01T10:00:00.000Z',
      });
    });

    describe('on a closed report', () => {
      const closed = {
        status: 'closed',
        closeReason: 'resolved',
        closedAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00.000Z',
      };
      const changedAt = '2026-12-03T10:00:00.000Z';

      beforeEach(async () => {
        await patch(id, closeAs('resolved'));
        at(changedAt);
      });

      it.each([
        ['the reason', { closeReason: 'duplicate' }, { closeReason: 'duplicate' }],
        ['the reason with the status', closeAs('spam'), { closeReason: 'spam' }],
      ])('changes only %s', async (_, body, change) => {
        expect(await patch(id, body)).toMatchObject({ ...closed, ...change, updatedAt: changedAt });
      });

      it.each([[{ status: 'closed' }], [closeAs('resolved')]])('changes nothing for %o', async (body) => {
        expect(await patch(id, body)).toMatchObject(closed);
      });

      it('reopens', async () => {
        expect(await patch(id, { status: 'open' })).toMatchObject({
          status: 'open',
          closeReason: null,
          closedAt: null,
          updatedAt: changedAt,
        });
      });

      it('needs a new reason and gets a new date when it closes again', async () => {
        await patch(id, { status: 'open' });

        await expectValidationError(await updateFeedback(admin, id, { status: 'closed' }), 'closeReason');
        expect(await patch(id, closeAs('spam'))).toMatchObject({ closedAt: changedAt });
      });

      it('refuses to reopen with a reason', async () => {
        await expectValidationError(
          await updateFeedback(admin, id, { status: 'open', closeReason: 'spam' }),
          'closeReason',
        );
        expect(await patch(id, {})).toMatchObject(closed);
      });
    });

    it.each([
      [{ status: 'closed' }, 'closeReason'],
      [{ closeReason: 'spam' }, 'closeReason'],
      [{ status: 'handled' }, 'status'],
      [{ isRead: 'yes' }, 'isRead'],
      [{ title: 'Changed' }, 'title'],
    ])('rejects %o on an open report', async (body, path) => {
      await expectValidationError(await updateFeedback(admin, id, body), path);
      expect(await patch(id, {})).toMatchObject({ status: 'open', updatedAt: '2026-12-01T10:00:00.000Z' });
    });

    describe('isRead', () => {
      const readFeedback = async () => {
        const response = await getFeedback(admin, id);
        return response.json<FeedbackResponseDto>();
      };

      const getReadAt = () => env.DB.prepare('SELECT read_at FROM feedback WHERE id = ?1').bind(id).first('read_at');

      it('stays unread when the report is only read', async () => {
        const { secret } = await newApiKey(admin, [Permission.FeedbackRead]);

        await getFeedback(withKey(secret), id);
        await searchFeedback(withKey(secret));

        expect(await readFeedback()).toMatchObject({ isRead: false });
        expect(await readFeedback()).toMatchObject({ isRead: false });
      });

      it('marks a report read and unread again', async () => {
        expect(await patch(id, { isRead: true })).toMatchObject({ isRead: true });
        expect(await readFeedback()).toMatchObject({ isRead: true });
        const { items } = await readSearch(await searchFeedback(admin));
        expect(items).toMatchObject([{ id, isRead: true }]);

        expect(await patch(id, { isRead: false })).toMatchObject({ isRead: false });
        expect(await readFeedback()).toMatchObject({ isRead: false });
      });

      it('keeps the first time it was read', async () => {
        await patch(id, { isRead: true });
        at('2026-12-04T10:00:00.000Z');

        await patch(id, { isRead: true });

        expect(await getReadAt()).toBe('2026-12-01T10:00:00.000Z');
      });

      it.each([[{ isRead: true }], [{ isRead: true, status: 'open' }]])(
        'keeps updatedAt and the place in the updated order for %o',
        async (body) => {
          const other = await submitFeedback();
          const { nextCursor } = await readSearch(await searchFeedback(admin, { order: 'updated' }));
          at('2026-12-05T10:00:00.000Z');

          expect(await patch(id, body)).toMatchObject({ isRead: true, updatedAt: '2026-12-01T10:00:00.000Z' });

          expect(await searchIds(admin, { order: 'updated' })).toEqual([id, other]);
          expect(await searchIds(admin, { order: 'updated', cursor: nextCursor ?? '' })).toEqual([]);
        },
      );

      it('moves the report in the updated order together with a status change', async () => {
        const other = await submitFeedback();
        at('2026-12-05T10:00:00.000Z');

        expect(await patch(id, { ...closeAs('spam'), isRead: true })).toMatchObject({
          closeReason: 'spam',
          isRead: true,
          updatedAt: '2026-12-05T10:00:00.000Z',
        });

        expect(await searchIds(admin, { order: 'updated' })).toEqual([other, id]);
      });

      it('stays read when only the status changes', async () => {
        await patch(id, { isRead: true });

        expect(await patch(id, closeAs('spam'))).toMatchObject({ isRead: true });
        expect(await patch(id, { status: 'open' })).toMatchObject({ isRead: true });
      });
    });

    describe('when the report changes after it was read', () => {
      const { getAll } = CommentRepository.prototype;

      const onRead = (change: () => Promise<unknown>) =>
        vi.spyOn(CommentRepository.prototype, 'getAll').mockImplementation(async function (
          this: CommentRepository,
          feedbackId,
        ) {
          const comments = await getAll.call(this, feedbackId);
          await change();
          return comments;
        });

      const onFirstRead = (change: () => Promise<unknown>) => {
        const spy = onRead(async () => {
          spy.mockRestore();
          at('2026-12-03T10:00:00.000Z');
          await change();
        });
      };

      beforeEach(async () => {
        await patch(id, closeAs('resolved'));
      });

      it.each([[{ closeReason: 'duplicate' }], [{ closeReason: 'resolved', isRead: true }]])(
        'does not undo a reopen with %o',
        async (body) => {
          onFirstRead(() => patch(id, { status: 'open' }));

          await expectValidationError(await updateFeedback(admin, id, body), 'closeReason');
          expect(await patch(id, {})).toMatchObject({ status: 'open', closeReason: null, isRead: false });
          expect(await searchIds(admin, { status: 'open', query: 'upload' })).toEqual([id]);
        },
      );

      it('applies the change to the new state', async () => {
        onFirstRead(() => patch(id, { status: 'open' }));

        expect(await patch(id, closeAs('duplicate'))).toMatchObject({
          closeReason: 'duplicate',
          closedAt: '2026-12-03T10:00:00.000Z',
        });
        expect(await searchIds(admin, { closeReason: 'duplicate', query: 'upload' })).toEqual([id]);
      });

      it('returns 404 when it was deleted', async () => {
        onFirstRead(() => deleteFeedback(admin, id));

        await expectNotFound(await updateFeedback(admin, id, closeAs('duplicate')));
      });

      it('gives up when it changes every time', async () => {
        const read = onRead(() => env.DB.prepare('UPDATE feedback SET update_seq = update_seq + 1').run());

        const response = await updateFeedback(admin, id, closeAs('duplicate'));

        expect(response.status).toBe(409);
        expect(await response.json()).toEqual({ message: 'Feedback changed at the same time' });
        expect(read).toHaveBeenCalledTimes(3);
      });
    });

    it('rejects a body that is not JSON', async () => {
      const response = await updateFeedback(admin, id, undefined);

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ message: 'Invalid JSON' });
    });

    it.each([[{}], [{ status: 'open' }], [{ isRead: false }]])('changes nothing for %o', async (body) => {
      const before = await readSearch(await searchFeedback(admin, { order: 'updated' }));
      at('2026-12-05T10:00:00.000Z');

      expect(await patch(id, body)).toMatchObject({ status: 'open', updatedAt: '2026-12-01T10:00:00.000Z' });
      const after = await readSearch(
        await searchFeedback(admin, { order: 'updated', cursor: before.nextCursor ?? '' }),
      );
      expect(after.items).toEqual([]);
    });

    it('returns 404 for an unknown report', async () => {
      await expectNotFound(await updateFeedback(admin, 'missing', closeAs('spam')));
    });
  });

  describe('DELETE /v1/feedback/:id', () => {
    it('hides the report from every read', async () => {
      const id = await submitFeedback({ title: 'Delete me please' });
      const kept = await submitFeedback();

      const response = await deleteFeedback(admin, id);

      expect(response.status).toBe(204);
      expect(await response.text()).toBe('');
      await expectNotFound(await getFeedback(admin, id));
      await expectNotFound(await updateFeedback(admin, id, closeAs('spam')));
      await expectNotFound(await deleteFeedback(admin, id));
      expect(await searchIds(admin)).toEqual([kept]);
      expect(await searchIds(admin, { order: 'updated' })).toEqual([kept]);
      expect(await searchIds(admin, { query: 'delete' })).toEqual([]);
      expect(await countSearchEntries(id)).toBe(0);
      expect(await countSearchEntries(kept)).toBe(1);
    });

    it('returns 404 for an unknown report', async () => {
      await expectNotFound(await deleteFeedback(admin, 'missing'));
    });
  });

  describe('DELETE /v1/feedback?clientIp=', () => {
    const clientIp = '2001:db8::7';

    it('hides every report from that address and no other', async () => {
      const [first, second, closed] = await storeReports(3, { clientIp, title: 'Zeppelin' });
      const neighbour = await storeReport({ clientIp: '2001:db8::77', title: 'Zeppelin' });
      const unknown = await storeReport({ clientIp: null, title: 'Zeppelin' });
      await updateFeedback(admin, closed, closeAs('resolved'));

      const response = await deleteFeedbackFrom(admin, { clientIp });

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ deleted: 3, hasMore: false });
      expect(await searchIds(admin)).toEqual([unknown, neighbour]);
      expect(await searchIds(admin, { order: 'updated' })).toEqual([neighbour, unknown]);
      expect(await searchIds(admin, { query: 'zeppelin' })).toEqual([unknown, neighbour]);
      for (const id of [first, second, closed]) {
        await expectNotFound(await getFeedback(admin, id));
        expect(await countSearchEntries(id)).toBe(0);
      }
      expect(await countSearchEntries(neighbour)).toBe(1);
    });

    it('deletes at most 100 reports per call, oldest first', async () => {
      const oldest = await storeReports(100, { clientIp });
      const newest = await storeReports(2, { clientIp });

      const first = await deleteFeedbackFrom(admin, { clientIp });

      expect(await first.json()).toEqual({ deleted: 100, hasMore: true });
      expect(await getDeletedInOrder()).toEqual(oldest);
      expect(await searchIds(admin, { clientIp, order: 'updated' })).toEqual(newest);

      const second = await deleteFeedbackFrom(admin, { clientIp });

      expect(await second.json()).toEqual({ deleted: 2, hasMore: false });
      expect(await getDeletedInOrder()).toEqual([...oldest, ...newest]);
    });

    it('has no more after exactly 100 reports', async () => {
      await storeReports(100, { clientIp });

      const response = await deleteFeedbackFrom(admin, { clientIp });

      expect(await response.json()).toEqual({ deleted: 100, hasMore: false });
    });

    it('deletes nothing for an address without reports', async () => {
      const kept = await storeReport({ clientIp });

      const response = await deleteFeedbackFrom(admin, { clientIp: '2001:db8::8' });

      expect(await response.json()).toEqual({ deleted: 0, hasMore: false });
      expect(await searchIds(admin)).toEqual([kept]);
    });

    it.each<[Record<string, string>, string]>([
      [{}, 'clientIp'],
      [{ clientIp: '' }, 'clientIp'],
      [{ clientIp: '2001:db8::/32' }, 'clientIp'],
      [{ clientIp, status: 'closed' }, 'status'],
    ])('rejects %o and deletes nothing', async (params, path) => {
      const kept = await storeReport({ clientIp });

      const response = await deleteFeedbackFrom(admin, params);

      await expectValidationError(response, path);
      expect(await searchIds(admin)).toEqual([kept]);
    });
  });

  describe('access', () => {
    type Route = {
      name: string;
      send: (caller: Caller, id: string) => Promise<Response>;
      success: number;
    };

    const permissionRoutes: (Route & { permissions: Permission[] })[] = [
      {
        name: 'searchFeedback',
        send: (caller) => searchFeedback(caller),
        success: 200,
        permissions: [Permission.FeedbackRead],
      },
      {
        name: 'searchFeedback by address',
        send: (caller) => searchFeedback(caller, { clientIp: '192.0.2.1' }),
        success: 200,
        permissions: [Permission.FeedbackRead, Permission.IpRead],
      },
      { name: 'getFeedback', send: getFeedback, success: 200, permissions: [Permission.FeedbackRead] },
      {
        name: 'updateFeedback',
        send: (caller, id) => updateFeedback(caller, id, closeAs('spam')),
        success: 200,
        permissions: [Permission.FeedbackRead, Permission.FeedbackUpdate],
      },
      {
        name: 'updateFeedback read marker',
        send: (caller, id) => updateFeedback(caller, id, { isRead: true }),
        success: 200,
        permissions: [Permission.FeedbackRead, Permission.FeedbackUpdate],
      },
      {
        name: 'createComment',
        send: (caller, id) => createComment(caller, id, { body: 'Looking.' }),
        success: 201,
        permissions: [Permission.FeedbackRead, Permission.CommentCreate],
      },
    ];

    const adminRoutes: Route[] = [
      { name: 'deleteFeedback', send: deleteFeedback, success: 204 },
      {
        name: 'deleteFeedback by address',
        send: (caller) => deleteFeedbackFrom(caller, { clientIp: '192.0.2.1' }),
        success: 200,
      },
      {
        name: 'deleteComment',
        send: async (caller, id) => {
          const comment = await addComment(admin, id, 'Looking.');
          return deleteComment(caller, id, comment.id);
        },
        success: 204,
      },
    ];

    const allPermissions = Object.values(Permission);

    const expectUnauthenticated = async (response: Response) => {
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ message: 'Unauthenticated' });
    };

    const expectForbidden = async (response: Response) => {
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ message: 'Forbidden' });
    };

    let id: string;

    beforeEach(async () => {
      id = await storeReport({ clientIp: '192.0.2.1' });
    });

    describe.each([...permissionRoutes, ...adminRoutes])('$name', ({ send }) => {
      it('rejects a caller without credentials', async () => {
        await expectUnauthenticated(await send(anonymous, id));
      });

      it.each(['Bearer fbk_unknown', 'Bearer', 'Basic dXNlcjpwYXNz', 'fbk_unknown'])(
        'rejects the authorization %j',
        async (authorization) => {
          await expectUnauthenticated(await send({ authorization }, id));
        },
      );

      it('rejects a revoked key', async () => {
        const key = await newApiKey(admin, allPermissions);
        await deleteApiKey(admin, key.id);

        await expectUnauthenticated(await send(withKey(key.secret), id));
      });

      it('prefers a bad key over a valid session', async () => {
        await expectUnauthenticated(await send({ ...admin, authorization: 'Bearer fbk_unknown' }, id));
      });
    });

    describe.each(permissionRoutes)('$name', ({ send, success, permissions }) => {
      it.each(permissions)('rejects a key without %s', async (permission) => {
        const { secret } = await newApiKey(
          admin,
          allPermissions.filter((other) => other !== permission),
        );

        await expectForbidden(await send(withKey(secret), id));
      });

      it(`allows a key with only ${permissions.join(' and ')}`, async () => {
        const { secret } = await newApiKey(admin, permissions);

        const caller = withKey(secret);

        expect(await statusOf(send(caller, id))).toBe(success);
      });

      it('allows a signed-in admin', async () => {
        expect(await statusOf(send(admin, id))).toBe(success);
      });
    });

    describe.each(adminRoutes)('$name', ({ send, success }) => {
      it('rejects a key with every permission', async () => {
        const { secret } = await newApiKey(admin, allPermissions);

        await expectForbidden(await send(withKey(secret), id));
        expect(await statusOf(getFeedback(admin, id))).toBe(200);
      });

      it('allows a signed-in admin', async () => {
        expect(await statusOf(send(admin, id))).toBe(success);
      });
    });
  });
});
