import type { ApiKeyCreateResponseDto, CommentResponseDto, FeedbackResponseDto } from '@futo-org/feedback-sdk';
import { Permission } from '@futo-org/feedback-sdk';
import { beforeEach, describe, expect, it } from 'vitest';
import { expectValidationError, isoUtcMillis, uuidV7 } from '../test/helpers.js';
import {
  addComment,
  type Caller,
  createComment,
  deleteApiKey,
  deleteComment,
  deleteFeedback,
  getFeedback,
  newApiKey,
  resetFeedback,
  searchFeedback,
  signInAdmin,
  statusOf,
  storeReport,
  updateApiKey,
  updateFeedback,
  withKey,
} from '../test/triage.js';

const getReport = async (caller: Caller, id: string) => {
  const response = await getFeedback(caller, id);
  return response.json<FeedbackResponseDto>();
};

const getBodies = async (caller: Caller, id: string) => {
  const { comments } = await getReport(caller, id);
  return comments.map(({ body }) => body);
};

const addComments = async (caller: Caller, id: string, count: number) => {
  for (let index = 0; index < count; index++) {
    await addComment(caller, id, `Comment ${index}`);
  }
};

const expectNotFound = async (response: Response, message: string) => {
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ message });
};

describe('comments', () => {
  let admin: Caller;
  let id: string;

  beforeEach(async () => {
    await resetFeedback();
    admin = await signInAdmin();
    id = await storeReport({});
  });

  describe('POST /v1/feedback/:id/comments', () => {
    it('adds a comment that the report then shows', async () => {
      const response = await createComment(admin, id, { body: '  Asked for a log.\n\nWaiting. ' });

      expect(response.status).toBe(201);
      const comment = await response.json<CommentResponseDto>();
      expect(comment).toEqual({
        id: expect.stringMatching(uuidV7),
        author: { type: 'admin', name: 'Avery Admin' },
        body: 'Asked for a log.\n\nWaiting.',
        createdAt: expect.stringMatching(isoUtcMillis),
      });
      expect(await getReport(admin, id)).toMatchObject({ comments: [comment] });
    });

    it('names an admin without a name by their email', async () => {
      const riley = await signInAdmin({ name: '', email: 'riley@futo.org' });

      const { author } = await addComment(riley, id, 'Looking.');

      expect(author).toEqual({ type: 'admin', name: 'riley@futo.org' });
    });

    it.each([
      ['works', async () => {}],
      ['is renamed', async ({ id }: ApiKeyCreateResponseDto) => updateApiKey(admin, id, { name: 'Renamed' })],
      ['is deleted', async ({ id }: ApiKeyCreateResponseDto) => deleteApiKey(admin, id)],
    ])('shows the name an API key had when it %s', async (_, change) => {
      const key = await newApiKey(admin, [Permission.FeedbackRead, Permission.CommentCreate], 'Triage agent');
      await addComment(withKey(key.secret), id, 'Likely a duplicate.');
      await change(key);

      const { comments } = await getReport(admin, id);

      expect(comments).toMatchObject([
        { author: { type: 'api-key', name: 'Triage agent' }, body: 'Likely a duplicate.' },
      ]);
    });

    it('accepts 4000 characters that the script sent as escapes', async () => {
      const escaped = String.raw`\u3042`.repeat(4000);

      const response = await createComment(admin, id, `{"body":"${escaped}"}`);

      expect(response.status).toBe(201);
      expect(await getBodies(admin, id)).toEqual(['あ'.repeat(4000)]);
    });

    it.each([
      ['body', {}],
      ['body', { body: ' \n ' }],
      ['body', { body: 'a'.repeat(4001) }],
      ['author', { body: 'a', author: 'Avery Admin' }],
    ])('rejects an invalid %s', async (path, dto) => {
      await expectValidationError(await createComment(admin, id, dto), path);
      expect(await getBodies(admin, id)).toEqual([]);
    });

    describe('from API keys', () => {
      let triage: Caller;
      let sync: Caller;

      beforeEach(async () => {
        const permissions = [Permission.FeedbackRead, Permission.CommentCreate];
        const triageKey = await newApiKey(admin, permissions);
        const syncKey = await newApiKey(admin, permissions);
        triage = withKey(triageKey.secret);
        sync = withKey(syncKey.secret);
        await addComment(admin, id, 'Looking.');
        await addComments(triage, id, 100);
        await addComments(sync, id, 99);
      });

      it('stop at 200 on one report, also for two at once', async () => {
        const other = await storeReport({});

        const responses = await Promise.all([
          createComment(triage, id, { body: 'Last' }),
          createComment(sync, id, { body: 'Last' }),
        ]);

        expect(responses.map(({ status }) => status).toSorted((a, b) => a - b)).toEqual([201, 400]);
        const refused = responses.find(({ status }) => status === 400);
        expect(await refused?.json()).toEqual({ message: 'A report can have at most 200 comments from API keys' });
        expect(await getBodies(admin, id)).toHaveLength(201);
        expect(await statusOf(createComment(triage, other, { body: 'First' }))).toBe(201);
      });

      it('leave staff able to comment', async () => {
        await addComment(triage, id, 'Last');

        const response = await createComment(admin, id, { body: 'Fixed in 2.5.' });

        expect(response.status).toBe(201);
        expect(await getBodies(admin, id)).toHaveLength(202);
      });
    });

    it('returns 404 for an unknown report', async () => {
      await expectNotFound(await createComment(admin, 'missing', { body: 'a' }), 'Feedback not found');
    });

    it('returns 404 for a deleted report', async () => {
      await deleteFeedback(admin, id);

      await expectNotFound(await createComment(admin, id, { body: 'a' }), 'Feedback not found');
    });
  });

  describe('GET /v1/feedback/:id', () => {
    it('returns the comments of that report, oldest first', async () => {
      const other = await storeReport({});
      await addComment(admin, id, 'First');
      await addComment(admin, other, 'Elsewhere');
      await addComment(admin, id, 'Second');
      await addComment(admin, id, 'Third');

      expect(await getBodies(admin, id)).toEqual(['First', 'Second', 'Third']);
    });
  });

  describe('PATCH /v1/feedback/:id', () => {
    it('returns the comments of the updated report', async () => {
      const comment = await addComment(admin, id, 'Fixed in 2.5.');

      const response = await updateFeedback(admin, id, { status: 'closed', closeReason: 'resolved' });

      expect(await response.json()).toMatchObject({ status: 'closed', closeReason: 'resolved', comments: [comment] });
    });
  });

  describe('DELETE /v1/feedback/:id/comments/:commentId', () => {
    let comment: CommentResponseDto;

    beforeEach(async () => {
      comment = await addComment(admin, id, 'Wrong report');
    });

    it('removes only that comment', async () => {
      await addComment(admin, id, 'Kept');

      const response = await deleteComment(admin, id, comment.id);

      expect(response.status).toBe(204);
      expect(await response.text()).toBe('');
      expect(await getBodies(admin, id)).toEqual(['Kept']);
      await expectNotFound(await deleteComment(admin, id, comment.id), 'Comment not found');
    });

    it('returns 404 for an unknown comment', async () => {
      await expectNotFound(await deleteComment(admin, id, 'missing'), 'Comment not found');
    });

    it('returns 404 for a comment of another report', async () => {
      const other = await storeReport({});

      await expectNotFound(await deleteComment(admin, other, comment.id), 'Comment not found');
      expect(await getBodies(admin, id)).toEqual(['Wrong report']);
    });

    it('returns 404 for a comment of a deleted report', async () => {
      await deleteFeedback(admin, id);

      await expectNotFound(await deleteComment(admin, id, comment.id), 'Comment not found');
    });
  });

  it('never moves the report in the updated order', async () => {
    const { updatedAt } = await getReport(admin, id);
    const page = await searchFeedback(admin, { order: 'updated' });
    const { nextCursor } = await page.json<{ nextCursor: string }>();

    const comment = await addComment(admin, id, 'Seen');
    const commented = await getReport(admin, id);
    await deleteComment(admin, id, comment.id);
    const uncommented = await getReport(admin, id);

    const next = await searchFeedback(admin, { order: 'updated', cursor: nextCursor });
    expect(await next.json()).toMatchObject({ items: [] });
    expect([commented.updatedAt, uncommented.updatedAt]).toEqual([updatedAt, updatedAt]);
  });
});
