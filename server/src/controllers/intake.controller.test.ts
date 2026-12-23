import { deliver, QueueStub } from '../test/delivery.js';
import type { FeedbackResponseDto, FeedbackSearchResponseDto } from '@futo-org/feedback-sdk';
import { fileStub, newFile } from '@futo-org/feedback-sdk/test/stubs';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeedbackRepository } from '../repositories/feedback.repository.js';
import { StorageRepository } from '../repositories/storage.repository.js';
import {
  getAttachmentRows,
  getObjectJson,
  listObjectKeys,
  resetAttachments,
  submitFiles,
} from '../test/attachments.js';
import { countFeedback, dateTimeDataStub, getFeedbackRow, isoUtcMillis, newSubmit, uuidV7 } from '../test/helpers.js';
import { newMessage, submitHeld, withTrigger } from '../test/intake.js';
import { dispatch } from '../test/telemetry.js';
import {
  type Caller,
  countSearchEntries,
  deleteFeedback,
  getFeedback,
  resetFeedback,
  searchFeedback,
  signInAdmin,
  updateFeedback,
} from '../test/triage.js';

const png = () => newFile(fileStub.png, 'screenshot.png', 'image/png');
const log = () => newFile(fileStub.text, 'app.log', 'text/plain');

const typedSubmit = newSubmit({ kind: 'datetime', data: dateTimeDataStub });

const holdReport = async (overrides: Record<string, unknown> = {}, files: File[] = []) => {
  const { response, messages } = await submitHeld(newSubmit(overrides), { files });
  const { id } = await response.json<{ id: string }>();
  return { id, message: messages[0] };
};

describe('intake', () => {
  let admin: Caller;

  const searchIds = async (params: Record<string, string> = {}) => {
    const response = await searchFeedback(admin, params);
    const { items }: FeedbackSearchResponseDto = await response.json();
    return items.map(({ id }) => id);
  };

  beforeEach(async () => {
    await resetAttachments();
    await resetFeedback();
    admin = await signInAdmin();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('submit', () => {
    it('queues the report and stores its files and data', async () => {
      const { response, messages } = await submitHeld(
        { ...typedSubmit, appVersion: '2.4.0', platform: 'android', contactEmail: 'a@example.com', traceId: 't-1' },
        { files: [png(), log()], ip: '192.0.2.7' },
      );

      expect(response.status).toBe(201);
      const { id } = await response.json<{ id: string }>();
      expect(messages).toEqual([
        {
          version: 1,
          id,
          createdAt: expect.stringMatching(isoUtcMillis),
          project: 'immich',
          kind: 'datetime',
          category: 'bug',
          title: 'Upload fails',
          description: 'The upload button does nothing.',
          appVersion: '2.4.0',
          platform: 'android',
          contactEmail: 'a@example.com',
          traceId: 't-1',
          clientIp: '192.0.2.7',
          attachments: [
            { id: expect.stringMatching(uuidV7), fileName: 'screenshot.png', contentType: 'image/png', size: 70 },
            { id: expect.stringMatching(uuidV7), fileName: 'app.log', contentType: 'text/plain', size: 91 },
          ],
        },
      ]);
      const [{ attachments }] = messages as { attachments: { id: string }[] }[];
      const attachmentKeys = attachments.map((attachment) => `feedback/${id}/${attachment.id}`);
      expect(new Set(await listObjectKeys())).toEqual(new Set([...attachmentKeys, `feedback/${id}/data.json`]));
      expect(await countFeedback()).toBe(0);
    });

    it('queues no address without the Cloudflare header', async () => {
      const send = vi.fn();

      const response = await dispatch('/v1/submit', {
        init: {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(newSubmit()),
        },
        bindings: { INTAKE_QUEUE: { send } },
      });

      expect(response.status).toBe(201);
      expect(send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ clientIp: null }));
    });

    it('accepts a report while the database is down', async () => {
      const prepare = vi.fn(() => {
        throw new Error('D1 is down');
      });

      const { response, messages } = await submitHeld(typedSubmit, {
        files: [png()],
        bindings: { DB: { prepare, batch: prepare } as unknown as D1Database },
      });

      expect(response.status).toBe(201);
      expect(messages).toHaveLength(1);
      expect(prepare).not.toHaveBeenCalled();
    });

    it('answers 503, keeps the objects and logs the id when the queue send fails', async () => {
      const failure = new Error('Too Many Requests');
      const logError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const send = vi.fn().mockRejectedValue(failure);

      const { response } = await submitHeld(typedSubmit, {
        files: [png(), log()],
        bindings: { INTAKE_QUEUE: { send } as unknown as Queue },
      });

      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ message: 'Submit unavailable' });
      const [[{ id, attachments }]] = send.mock.calls as [[{ id: string; attachments: { id: string }[] }]];
      expect(attachments).toHaveLength(2);
      expect(new Set(await listObjectKeys())).toEqual(
        new Set([...attachments.map((file) => `feedback/${id}/${file.id}`), `feedback/${id}/data.json`]),
      );
      expect(logError).toHaveBeenCalledWith(expect.stringContaining(id), failure);
    });

    it('keeps the largest valid message under the 128 KB queue limit', async () => {
      const longestName = `${'😀'.repeat(251)}.log`;
      const escaped = String.fromCodePoint(1);

      const { response, messages } = await submitHeld(
        newSubmit({
          title: escaped.repeat(200),
          description: escaped.repeat(10_000),
          appVersion: escaped.repeat(64),
          traceId: escaped.repeat(128),
        }),
        { files: Array.from({ length: 3 }, () => newFile(fileStub.text, longestName, 'text/plain')) },
      );

      expect(response.status).toBe(201);
      expect(messages).toEqual([
        expect.objectContaining({
          description: escaped.repeat(10_000),
          attachments: Array.from({ length: 3 }, () => expect.objectContaining({ fileName: longestName })),
        }),
      ]);
      const size = new TextEncoder().encode(JSON.stringify(messages[0])).byteLength;
      expect(size).toBeGreaterThan(60_000);
      expect(size).toBeLessThan(127_900);
    });
  });

  describe('consumer', () => {
    it('shows a submitted report in the list, search and detail', async () => {
      const id = await submitFiles([png(), log()], { ...typedSubmit, title: 'Thumbnail flicker' });

      expect(await searchIds()).toEqual([id]);
      expect(await searchIds({ query: 'thumbnail' })).toEqual([id]);
      const response = await getFeedback(admin, id);
      expect(await response.json<FeedbackResponseDto>()).toMatchObject({
        id,
        title: 'Thumbnail flicker',
        status: 'open',
        data: dateTimeDataStub,
        attachments: [{ fileName: 'screenshot.png' }, { fileName: 'app.log' }],
      });
    });

    it('stores the address of the client', async () => {
      const { messages } = await submitHeld(newSubmit(), { ip: '2001:db8::7' });
      const [{ id }] = messages as { id: string }[];

      await deliver(messages);

      expect(await getFeedbackRow(id)).toMatchObject({ client_ip: '2001:db8::7' });
    });

    it.each([QueueStub.Intake, QueueStub.DeadLetter])(
      'stores a message from before addresses were kept from %s',
      async (queue) => {
        const { clientIp: _, ...message } = newMessage();

        const { acked } = await deliver([message], { queue });

        expect(acked).toEqual(['message-0']);
        expect(await getFeedbackRow(message.id)).toMatchObject({ client_ip: null });
      },
    );

    it('stores a message delivered twice once and keeps its triage', async () => {
      const { id, message } = await holdReport({ title: 'Thumbnail flicker' }, [png(), log()]);
      await deliver([message]);
      await updateFeedback(admin, id, { status: 'closed', closeReason: 'spam', isRead: true });
      const row = await getFeedbackRow(id);
      const attachments = await getAttachmentRows(id);

      const result = await deliver([message]);

      expect(result).toEqual({ acked: ['message-0'], retried: [] });
      expect(row).toMatchObject({ status: 'closed', close_reason: 'spam' });
      expect(await getFeedbackRow(id)).toEqual(row);
      expect(await countFeedback()).toBe(1);
      expect(await countSearchEntries(id)).toBe(1);
      expect(attachments).toHaveLength(2);
      expect(await getAttachmentRows(id)).toEqual(attachments);
    });

    it('keeps a deleted report deleted when its message comes again', async () => {
      const { id, message } = await holdReport();
      await deliver([message]);
      await deleteFeedback(admin, id);

      await deliver([message]);

      expect(await searchIds()).toEqual([]);
      expect(await countSearchEntries(id)).toBe(0);
    });

    it('stores a batch in one round trip, in the order of creation', async () => {
      const first = await holdReport({ title: 'First' }, [png()]);
      const second = await holdReport({ title: 'Second' });
      const third = await holdReport({ title: 'Third' }, [png(), log()]);
      const batch = vi.fn((statements: D1PreparedStatement[]) => env.DB.batch(statements));
      const DB = { prepare: (sql: string) => env.DB.prepare(sql), batch };

      const { acked } = await deliver([third.message, first.message, second.message], { bindings: { DB } });

      expect(acked).toHaveLength(3);
      expect(batch).toHaveBeenCalledOnce();
      expect(await searchIds()).toEqual([third.id, second.id, first.id]);
    });

    it('stores the valid messages beside an unreadable one in one round trip', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const { id, message } = await holdReport();
      const batch = vi.fn((statements: D1PreparedStatement[]) => env.DB.batch(statements));
      const DB = { prepare: (sql: string) => env.DB.prepare(sql), batch };

      const { acked } = await deliver([{ version: 2 }, message], { bindings: { DB } });

      expect(acked).toEqual(['message-1']);
      expect(batch).toHaveBeenCalledOnce();
      expect(await searchIds()).toEqual([id]);
    });

    it('retries only the failing message of a batch', async () => {
      const logError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const first = await holdReport({ title: 'First' });
      const poison = await holdReport({ title: 'Poison' });
      const last = await holdReport({ title: 'Last' });

      const result = await withTrigger("BEFORE INSERT ON feedback WHEN NEW.title = 'Poison'", () =>
        deliver([first.message, poison.message, { version: 2 }, last.message]),
      );

      expect(new Set(result.acked)).toEqual(new Set(['message-0', 'message-3']));
      expect(new Set(result.retried)).toEqual(
        new Set([
          { msgId: 'message-1', delaySeconds: 30 },
          { msgId: 'message-2', delaySeconds: 30 },
        ]),
      );
      expect(new Set(await searchIds())).toEqual(new Set([first.id, last.id]));
      expect(logError).toHaveBeenCalledTimes(2);
    });

    it.each([
      [1, 30],
      [2, 60],
      [3, 120],
      [4, 240],
      [5, 300],
      [100, 300],
    ])('delays the retry after attempt %i by %i seconds', async (attempts, delaySeconds) => {
      vi.spyOn(console, 'error').mockImplementation(() => {});

      const { retried } = await deliver([{ version: 2 }], { attempts });

      expect(retried).toEqual([{ msgId: 'message-0', delaySeconds }]);
    });

    it('stores nothing when one write fails and all of it on redelivery', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const { id, message } = await holdReport({}, [png(), log()]);

      const { retried } = await withTrigger("BEFORE INSERT ON attachment WHEN NEW.file_name = 'app.log'", () =>
        deliver([message]),
      );

      expect(retried).toHaveLength(1);
      expect(await countFeedback()).toBe(0);
      expect(await countSearchEntries(id)).toBe(0);
      const { acked } = await deliver([message], { attempts: 2 });
      expect(acked).toEqual(['message-0']);
      expect(await searchIds({ query: 'upload' })).toEqual([id]);
      expect(await getAttachmentRows(id)).toHaveLength(2);
    });

    it.each([
      ['feedback_search', 'rowid = (SELECT seq FROM feedback WHERE id = ?1)'],
      ['attachment', 'feedback_id = ?1'],
    ])('restores missing %s rows on redelivery', async (table, isOfReport) => {
      const { id, message } = await holdReport({}, [png(), log()]);
      await deliver([message]);
      await env.DB.prepare(`DELETE FROM ${table} WHERE ${isOfReport}`).bind(id).run();

      await deliver([message]);

      expect(await countSearchEntries(id)).toBe(1);
      expect(await getAttachmentRows(id)).toHaveLength(2);
    });
  });

  describe('dead-letter consumer', () => {
    const deliverDead = (bodies: unknown[]) => deliver(bodies, { queue: QueueStub.DeadLetter, attempts: 7 });

    const spyPut = () => vi.spyOn(StorageRepository.prototype, 'put');

    it('saves the message, stores the report and removes the copy', async () => {
      const { id, message } = await holdReport({ title: 'Thumbnail flicker' }, [png()]);
      const keysAtInsert: string[][] = [];
      const create = FeedbackRepository.prototype.create;
      vi.spyOn(FeedbackRepository.prototype, 'create').mockImplementation(async function (
        this: FeedbackRepository,
        reports,
      ) {
        keysAtInsert.push(await listObjectKeys());
        await create.call(this, reports);
      });

      const result = await deliverDead([message]);

      expect(result).toEqual({ acked: ['message-0'], retried: [] });
      expect(keysAtInsert).toEqual([expect.arrayContaining([`dead-letter/${id}.json`])]);
      expect(await searchIds({ query: 'thumbnail' })).toEqual([id]);
      expect(await getAttachmentRows(id)).toHaveLength(1);
      expect(await listObjectKeys()).toEqual([expect.stringContaining(`feedback/${id}/`)]);
    });

    it('keeps the copy and retries with the queue delay when the insert fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const { id, message } = await holdReport();

      const result = await withTrigger('BEFORE INSERT ON feedback', () => deliverDead([message]));

      expect(result).toEqual({ acked: [], retried: [{ msgId: 'message-0', delaySeconds: undefined }] });
      expect(await getObjectJson(`dead-letter/${id}.json`)).toEqual(message);
      expect(await countFeedback()).toBe(0);
    });

    it('stores the report on a later attempt and then removes the copy', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const { id, message } = await holdReport();
      await withTrigger('BEFORE INSERT ON feedback', () => deliverDead([message]));

      const { acked } = await deliverDead([message]);

      expect(acked).toEqual(['message-0']);
      expect(await searchIds()).toEqual([id]);
      expect(await listObjectKeys()).toEqual([]);
    });

    it.each([
      ['of an unknown version', { version: 2, id: '019a4a1c-0000-7000-8000-000000000001' }],
      ['that is not an object', 'hello'],
    ])('saves and drops a message %s', async (_, body) => {
      const logError = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await deliverDead([body, body]);

      expect(result).toEqual({ acked: ['message-0', 'message-1'], retried: [] });
      expect(await listObjectKeys()).toEqual([
        'dead-letter/invalid/message-0.json',
        'dead-letter/invalid/message-1.json',
      ]);
      expect(await getObjectJson('dead-letter/invalid/message-0.json')).toEqual(body);
      expect(await countFeedback()).toBe(0);
      expect(logError).toHaveBeenCalledTimes(2);
    });

    it('retries an unreadable message it could not save', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      spyPut().mockRejectedValueOnce(new Error('R2 is down'));

      const { acked, retried } = await deliverDead([{ version: 2 }]);

      expect(acked).toEqual([]);
      expect(retried).toHaveLength(1);
    });
  });
});
