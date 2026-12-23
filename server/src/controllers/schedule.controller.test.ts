import { env } from 'cloudflare:workers';
import { DateTime } from 'luxon';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { FeedbackRepository } from '../repositories/feedback.repository.js';
import {
  countAttachments,
  getAttachmentRows,
  listObjectKeys,
  resetAttachments,
  submitFiles,
} from '../test/attachments.js';
import { getSessionRows, newProfile, signIn } from '../test/auth.js';
import { deliver } from '../test/delivery.js';
import { newDatabase } from '../test/database.js';
import { countFeedback, dateTimeDataStub, getFeedbackRow, newSubmit } from '../test/helpers.js';
import { newMessage, withTrigger } from '../test/intake.js';
import { eventsUrl, gaugesUrl, newGateway, newProdBindings, prodIdentity as identity } from '../test/gateway.js';
import { type FakeServer, fakeFetch } from '../test/fake-fetch.js';
import { newIssuer } from '../test/issuer.js';
import { dispatchScheduled } from '../test/telemetry.js';
import {
  addComment,
  type Caller,
  deleteFeedback,
  getFeedback,
  resetFeedback,
  searchFeedback,
  signInAdmin,
  statusOf,
  submitFeedback,
} from '../test/triage.js';

const newFile = (name: string) => new File(['the log'], name, { type: 'text/plain' });

const daysAfterDelete = async (id: string, days: number) => {
  const row = await getFeedbackRow(id);
  return DateTime.fromISO(String(row?.deleted_at), { zone: 'utc' }).plus({ days }).toJSDate();
};

const countSearchRows = async () => {
  const row = await env.DB.prepare(
    "SELECT COUNT(*) AS count FROM feedback_search WHERE feedback_search MATCH 'upload'",
  ).first<{ count: number }>();
  return row?.count;
};

describe('schedule', () => {
  let admin: Caller;
  let logError: MockInstance<typeof console.error>;

  const submitDeleted = async () => {
    const id = await submitFiles(
      [newFile('a.log'), newFile('b.log')],
      newSubmit({ kind: 'datetime', data: dateTimeDataStub }),
    );
    await deleteFeedback(admin, id);
    return id;
  };

  beforeEach(async () => {
    logError = vi.spyOn(console, 'error').mockImplementation(() => {});
    await resetFeedback();
    await resetAttachments();
    admin = await signInAdmin();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('gauges', () => {
    type GaugeOptions = { issuer?: FakeServer; scheduledTime?: Date; bindings?: Record<string, unknown> };

    const isUp = (dependency: string, value: number) =>
      `feedback_dependency,dependency=${dependency},${identity} up=${value}`;

    const toMeasurements = (lines: string[]) =>
      [...new Set(lines.map((line) => line.split(',', 1)[0]))].filter(
        (measurement) => measurement !== 'feedback' && measurement !== 'feedback_dependency',
      );

    const newQueue = (metrics: Partial<QueueMetrics>) => ({
      metrics: vi.fn().mockResolvedValue({ backlogCount: 0, backlogBytes: 0, ...metrics }),
    });

    const newHang = () => {
      const { promise: reached, resolve: reach } = Promise.withResolvers<void>();
      const hang = () => {
        reach();
        return new Promise<never>(() => {});
      };
      return { reached, hang };
    };

    const writeGauges = async ({ issuer, scheduledTime, bindings }: GaugeOptions = {}) => {
      const gateway = newGateway();
      fakeFetch(gateway, issuer ?? (await newIssuer()));
      await Promise.allSettled([dispatchScheduled({ scheduledTime, bindings: newProdBindings(bindings) })]);
      return gateway.getLines(gaugesUrl);
    };

    it('says every dependency is up', async () => {
      const lines = await writeGauges();

      expect(lines.filter((line) => line.startsWith('feedback_dependency'))).toEqual([
        isUp('d1', 1),
        isUp('r2', 1),
        isUp('queue', 1),
        isUp('issuer', 1),
      ]);
    });

    it('counts the dead letters and measures the database', async () => {
      await env.ATTACHMENTS.put('dead-letter/one.json', '{}');
      await env.ATTACHMENTS.put('dead-letter/invalid/two.json', '{}');
      await env.ATTACHMENTS.put('feedback/one/data.json', '{}');

      const lines = await writeGauges();

      expect(lines).toContain(`feedback_dead_letter,${identity} objects=2`);
      expect(lines).toContainEqual(expect.stringMatching(/^feedback_database,\S+ size_bytes=[1-9]\d+$/));
    });

    it('stops counting dead letters at 1,000', async () => {
      const objects = Array.from({ length: 1000 }, () => ({}));
      const list = vi.fn().mockResolvedValue({ objects, truncated: true });

      const lines = await writeGauges({ bindings: { ATTACHMENTS: { list } } });

      expect(list).toHaveBeenCalledExactlyOnceWith({ prefix: 'dead-letter/', limit: 1000 });
      expect(lines).toContain(`feedback_dead_letter,${identity} objects=1000`);
    });

    it('measures the intake backlog with one request', async () => {
      const queue = newQueue({ backlogCount: 7, oldestMessageTimestamp: new Date('2026-12-22T11:15:00Z') });

      const lines = await writeGauges({
        scheduledTime: new Date('2026-12-22T12:00:00Z'),
        bindings: { INTAKE_QUEUE: queue },
      });

      expect(queue.metrics).toHaveBeenCalledOnce();
      expect(lines).toContain(isUp('queue', 1));
      expect(lines).toContain(`feedback_queue,queue=intake,${identity} backlog_messages=7`);
      expect(lines).toContain(`feedback_queue,queue=intake,${identity} oldest_message_age_seconds=2700`);
    });

    it.each([
      ['the queue is empty', {}, 0],
      ['a message arrives after the run starts', { oldestMessageTimestamp: new Date('2026-12-22T12:00:01Z') }, 1],
    ])('has no backlog age when %s', async (_, metrics, backlogCount) => {
      const lines = await writeGauges({
        scheduledTime: new Date('2026-12-22T12:00:00Z'),
        bindings: { INTAKE_QUEUE: newQueue({ ...metrics, backlogCount }) },
      });

      expect(lines).toContain(`feedback_queue,queue=intake,${identity} backlog_messages=${backlogCount}`);
      expect(lines).toContain(`feedback_queue,queue=intake,${identity} oldest_message_age_seconds=0`);
    });

    it.each([
      ['d1', { DB: undefined }, ['feedback_dead_letter', 'feedback_queue']],
      ['r2', { ATTACHMENTS: undefined }, ['feedback_database', 'feedback_queue']],
      ['queue', { INTAKE_QUEUE: undefined }, ['feedback_database', 'feedback_dead_letter']],
    ])('says only %s is down when its check fails', async (dependency, bindings, gauges) => {
      const lines = await writeGauges({ bindings });

      expect(lines).toContainEqual(expect.stringMatching(/^feedback,\S+ heartbeat=1$/));
      expect(lines.filter((line) => line.endsWith('up=0'))).toEqual([isUp(dependency, 0)]);
      expect(lines.filter((line) => line.endsWith('up=1'))).toHaveLength(3);
      expect(toMeasurements(lines)).toEqual(gauges);
    });

    it('says only the issuer is down when it answers 503', async () => {
      const lines = await writeGauges({ issuer: { handle: () => new Response(null, { status: 503 }) } });

      expect(lines.filter((line) => line.endsWith('up=0'))).toEqual([isUp('issuer', 0)]);
    });

    it.each([
      {
        dependency: 'queue',
        toOptions: (hang: () => Promise<never>) => ({ bindings: { INTAKE_QUEUE: { metrics: hang } } }),
        gauges: ['feedback_database', 'feedback_dead_letter'],
      },
      {
        dependency: 'issuer',
        toOptions: (hang: () => Promise<never>) => ({ issuer: { handle: hang } }),
        gauges: ['feedback_database', 'feedback_dead_letter', 'feedback_queue'],
      },
    ])('gives up on the $dependency when it hangs', async ({ dependency, toOptions, gauges }) => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const { reached, hang } = newHang();

      const written = writeGauges(toOptions(hang));
      await reached;
      while (vi.getTimerCount() > 1) {
        await scheduler.wait(1);
      }
      await vi.advanceTimersByTimeAsync(3000);

      const lines = await written;
      expect(lines.filter((line) => line.endsWith('up=0'))).toEqual([isUp(dependency, 0)]);
      expect(lines.filter((line) => line.endsWith('up=1'))).toHaveLength(3);
      expect(toMeasurements(lines)).toEqual(gauges);
    });

    it('writes the heartbeat when the configuration is broken', async () => {
      const lines = await writeGauges({ bindings: { OIDC_ISSUER: 'not a url' } });

      expect(lines).toEqual([`feedback,${identity} heartbeat=1`]);
    });
  });

  describe('purge', () => {
    it('removes the comments of a purged report and no others', async () => {
      const id = await submitFeedback();
      await addComment(admin, id, 'Purged');
      await deleteFeedback(admin, id);
      const comment = await addComment(admin, await submitFeedback(), 'Kept');

      await dispatchScheduled({ scheduledTime: await daysAfterDelete(id, 31) });

      const { results } = await env.DB.prepare('SELECT id FROM comment').all();
      expect(results).toEqual([{ id: comment.id }]);
    });

    it('removes a report deleted more than 30 days ago', async () => {
      const id = await submitDeleted();
      const kept = await submitFiles([newFile('kept.log')]);
      const [attachment] = await getAttachmentRows(kept);
      const cutoff = await daysAfterDelete(id, 30);

      await dispatchScheduled({ scheduledTime: new Date(cutoff.getTime() + 1) });

      expect(await getFeedbackRow(id)).toBeNull();
      expect(await getFeedbackRow(kept)).not.toBeNull();
      expect(await countAttachments()).toBe(1);
      expect(await countSearchRows()).toBe(1);
      expect(await listObjectKeys()).toEqual([`feedback/${kept}/${attachment.id as string}`]);
    });

    it.each([29, 30])('keeps a report deleted %i days ago', async (days) => {
      const id = await submitDeleted();
      await submitFeedback();

      await dispatchScheduled({ scheduledTime: await daysAfterDelete(id, days) });

      expect(await getFeedbackRow(id)).not.toBeNull();
      expect(await getAttachmentRows(id)).toHaveLength(2);
      expect(await listObjectKeys()).toHaveLength(3);
    });

    it('removes a search row the delete left behind', async () => {
      const id = await submitDeleted();
      await submitFeedback({ title: 'Something else', description: 'No match.' });
      await env.DB.prepare(
        "INSERT INTO feedback_search (rowid, title) SELECT seq, 'upload' FROM feedback WHERE id = ?1",
      )
        .bind(id)
        .run();
      expect(await countSearchRows()).toBe(1);

      await dispatchScheduled({ scheduledTime: await daysAfterDelete(id, 31) });

      expect(await countSearchRows()).toBe(0);
    });

    it('takes the oldest 250 deletions in one run and the rest in the next', async () => {
      const messages = Array.from({ length: 251 }, () => newMessage());
      const [latest] = messages;
      const latestDeletion = DateTime.fromISO('2026-01-01T00:00:00.000Z');
      const feedbackRepository = new FeedbackRepository(newDatabase());
      await deliver(messages);
      for (const [minutes, { id }] of messages.entries()) {
        await feedbackRepository.delete([id], latestDeletion.minus({ minutes }).toJSDate().toISOString());
      }
      await submitFeedback();
      const scheduledTime = new Date('2026-03-01');

      await dispatchScheduled({ scheduledTime });

      expect(await countFeedback()).toBe(2);
      expect(await getFeedbackRow(latest.id)).not.toBeNull();

      await dispatchScheduled({ scheduledTime });

      expect(await countFeedback()).toBe(1);
    });

    it('keeps every row when the objects cannot be removed, then finishes', async () => {
      const id = await submitDeleted();
      await submitFeedback();
      const scheduledTime = await daysAfterDelete(id, 31);
      const bucket = {
        list: () => env.ATTACHMENTS.list(),
        delete: () => Promise.reject(new Error('R2 is down')),
      };

      await expect(dispatchScheduled({ scheduledTime, bindings: { ATTACHMENTS: bucket } })).rejects.toThrow(
        'R2 is down',
      );

      expect(await getAttachmentRows(id)).toHaveLength(2);
      expect(await listObjectKeys()).toHaveLength(3);

      await dispatchScheduled({ scheduledTime });

      expect(await getFeedbackRow(id)).toBeNull();
      expect(await listObjectKeys()).toEqual([]);
    });

    it('logs why a purge failed', async () => {
      const id = await submitDeleted();
      await submitFeedback();
      const scheduledTime = await daysAfterDelete(id, 31);
      const error = new Error('R2 is down');
      const bucket = { list: () => env.ATTACHMENTS.list(), delete: () => Promise.reject(error) };

      await Promise.allSettled([dispatchScheduled({ scheduledTime, bindings: { ATTACHMENTS: bucket } })]);

      expect(logError).toHaveBeenCalledWith(error);
    });

    it('keeps the report closed to staff when only the objects are gone, then finishes', async () => {
      const id = await submitDeleted();
      await submitFeedback();
      const scheduledTime = await daysAfterDelete(id, 31);

      await withTrigger('BEFORE DELETE ON feedback', () =>
        expect(dispatchScheduled({ scheduledTime })).rejects.toThrow('disk full'),
      );

      expect(await listObjectKeys()).toEqual([]);
      expect(await getAttachmentRows(id)).toHaveLength(2);
      const staff = await signInAdmin();
      expect(await statusOf(getFeedback(staff, id))).toBe(404);

      await dispatchScheduled({ scheduledTime });

      expect(await getFeedbackRow(id)).toBeNull();
      expect(await countAttachments()).toBe(0);
    });

    it('never hides a new report from a poller', async () => {
      await submitFeedback();
      const id = await submitFeedback();
      const page = await searchFeedback(admin, { order: 'updated' });
      const { nextCursor } = await page.json<{ nextCursor: string }>();
      await deleteFeedback(admin, id);
      await dispatchScheduled({ scheduledTime: await daysAfterDelete(id, 31) });

      const added = await submitFeedback();

      const next = await searchFeedback(await signInAdmin(), { order: 'updated', cursor: nextCursor });
      const { items }: { items: { id: string }[] } = await next.json();
      expect(items.map((item) => item.id)).toEqual([added]);
    });

    it('counts the reports and objects it removed', async () => {
      const id = await submitDeleted();
      await submitFeedback();
      const gateway = newGateway();
      fakeFetch(gateway);

      await dispatchScheduled({
        scheduledTime: await daysAfterDelete(id, 31),
        bindings: newProdBindings(),
      });

      expect(gateway.getLines(eventsUrl)).toEqual(
        expect.arrayContaining([
          `feedback,resource=report,${identity} purged=1`,
          `feedback,resource=object,${identity} purged=3`,
        ]),
      );
    });

    it('still writes the heartbeat when it fails', async () => {
      const gateway = newGateway();
      fakeFetch(gateway);

      await expect(dispatchScheduled({ bindings: newProdBindings({ DB: undefined }) })).rejects.toThrow(
        "Cannot read properties of undefined (reading 'prepare')",
      );

      expect(gateway.getLines(gaugesUrl)).toContainEqual(expect.stringMatching(/^feedback,\S+ heartbeat=1$/));
    });
  });

  describe('sessions', () => {
    it('removes a session at its expiry and keeps a later one', async () => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-01T00:00:00.000Z') });
      const issuer = await newIssuer();
      fakeFetch(issuer);
      const expired = newProfile();
      const live = newProfile();
      await signIn(issuer, { profile: expired });
      vi.setSystemTime(new Date('2026-12-01T00:00:00.001Z'));
      await signIn(issuer, { profile: live });

      await dispatchScheduled({ scheduledTime: new Date('2026-12-01T12:00:00.000Z') });

      expect(await getSessionRows(expired.sub)).toEqual([]);
      expect(await getSessionRows(live.sub)).toHaveLength(1);
    });
  });
});
