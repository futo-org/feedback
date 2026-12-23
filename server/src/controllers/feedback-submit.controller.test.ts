import { submitHeldBody } from '../test/delivery.js';
import { fileStub } from '@futo-org/feedback-sdk/test/stubs';
import { createExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  listObjectKeys,
  newBodyStream,
  newRawForm,
  type RawPart,
  rawHeaders,
  resetAttachments,
} from '../test/attachments.js';
import { expectValidationError, fakeSiteverify, newSubmit } from '../test/helpers.js';

const KiB = 1024;
const MiB = 1024 * KiB;

const newBody = (overrides: Record<string, unknown> = {}): RawPart => [
  'name="body"',
  JSON.stringify(newSubmit(overrides)),
];
const newAttachment = (content: Uint8Array): RawPart => ['name="attachment"; filename="app.log"', content];
const newText = (bytes: number) => new Uint8Array(bytes).fill(0x61);

const submitStream = async (
  parts: RawPart[],
  { failAt, bucket }: { failAt?: number; bucket?: Partial<R2Bucket> } = {},
) => {
  const { body, progress } = newBodyStream(newRawForm(parts), { failAt });
  const { response, messages } = await submitHeldBody(
    { headers: rawHeaders, body },
    { bindings: bucket && { ATTACHMENTS: bucket as R2Bucket } },
  );
  return { response, messages, progress };
};

const newBucket = (put: (key: string, value: Uint8Array) => Promise<unknown>) => ({
  put: put as unknown as R2Bucket['put'],
  delete: vi.fn((keys: string | string[]) => env.ATTACHMENTS.delete(keys)),
});

describe('POST /v1/submit as a multipart stream', () => {
  beforeEach(async () => {
    fakeSiteverify();
    await resetAttachments();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('holds one attachment at a time', async () => {
    const [name, json] = newBody();
    const body: RawPart = [name, String(json).padEnd(512 * KiB)];
    const files = Array.from({ length: 3 }, () => newAttachment(newText(5 * MiB)));
    const { body: stream, progress } = newBodyStream(newRawForm([body, ...files]));
    const heldAtPut: number[] = [];
    let stored = 0;
    const bucket = newBucket(async (_, value) => {
      heldAtPut.push(progress.read - stored);
      await scheduler.wait(5);
      heldAtPut.push(progress.read - stored);
      stored += value.byteLength;
    });

    const { response } = await submitHeldBody(
      { headers: rawHeaders, body: stream },
      { bindings: { ATTACHMENTS: bucket as unknown as R2Bucket } },
    );

    expect(response.status).toBe(201);
    expect(stored).toBe(15 * MiB);
    expect(heldAtPut).toHaveLength(6);
    expect(Math.max(...heldAtPut)).toBeLessThanOrEqual(5 * MiB + 512 * KiB + 16 * KiB);
  });

  it('rejects an attachment before the body part', async () => {
    const { response, messages } = await submitStream([newAttachment(fileStub.text), newBody()]);

    await expectValidationError(response, 'body');
    expect(messages).toEqual([]);
    expect(await listObjectKeys()).toEqual([]);
  });

  it.each([
    ['absent', undefined],
    ['null', null],
  ])('queues a default title when the title is %s', async (_, title) => {
    const description = 'Uploads stop at 50%\nIt happens on every file.';

    const { response, messages } = await submitStream([
      newBody({ title, description, category: 'question', platform: 'web' }),
    ]);

    expect(response.status).toBe(201);
    expect(messages).toEqual([expect.objectContaining({ title: 'Question from immich-web', description })]);
  });

  it.each([
    ['an invalid report', { title: 'ab' }, 400],
    ['a rejected token', { turnstileToken: 'forged-token' }, 403],
  ])('does not read the files of %s', async (_, overrides, status) => {
    const { response, progress } = await submitStream([newBody(overrides), newAttachment(newText(5 * MiB))]);

    expect(response.status).toBe(status);
    expect(progress.read).toBeLessThan(16 * KiB);
  });

  it('stops reading a file at 5 MiB', async () => {
    const { response, progress } = await submitStream([newBody(), newAttachment(newText(12 * MiB))]);

    await expectValidationError(response, 'attachments.0');
    expect(progress.read).toBeLessThan(5 * MiB + 16 * KiB);
  });

  it('stops reading a file of another type after its first bytes', async () => {
    const pdf = Buffer.concat([fileStub.pdf, newText(4 * MiB)]);

    const { response, progress } = await submitStream([newBody(), newAttachment(pdf)]);

    await expectValidationError(response, 'attachments.0');
    expect(progress.read).toBeLessThan(16 * KiB);
  });

  it('accepts text with a character split at the end of its first bytes', async () => {
    const text = Buffer.from(`${'x'.repeat(511)}é`);

    const { response } = await submitStream([newBody(), newAttachment(text)]);

    expect(response.status).toBe(201);
  });

  it.each([
    ['a later file is refused', [newAttachment(fileStub.text), newAttachment(fileStub.pdf)], undefined],
    ['a fourth file arrives', Array.from({ length: 4 }, () => newAttachment(fileStub.text)), undefined],
    ['the body breaks off', [newAttachment(fileStub.text), newAttachment(newText(MiB))], 64 * KiB],
  ])('removes the stored files when %s', async (_, files, failAt) => {
    const put = vi.fn((key: string, value: Uint8Array) => env.ATTACHMENTS.put(key, value));

    const { response, messages } = await submitStream([newBody(), ...files], { failAt, bucket: newBucket(put) });

    expect(response.status).toBe(400);
    expect(put).toHaveBeenCalled();
    expect(await listObjectKeys()).toEqual([]);
    expect(messages).toEqual([]);
  });

  it('keeps the cleanup alive after the client disconnects', async () => {
    const ctx = createExecutionContext();
    const waitUntil = vi.spyOn(ctx, 'waitUntil');
    const kept: unknown[] = [];
    const bucket = newBucket(async (key, value) => {
      await env.ATTACHMENTS.put(key, value);
      kept.push(...waitUntil.mock.calls.flat());
    });
    const files = [newAttachment(fileStub.text), newAttachment(newText(MiB))];
    const { body } = newBodyStream(newRawForm([newBody(), ...files]), { failAt: 64 * KiB });

    void submitHeldBody(
      { headers: rawHeaders, body },
      { bindings: { ATTACHMENTS: bucket as unknown as R2Bucket }, ctx },
    );
    await vi.waitFor(() => expect(kept).toHaveLength(1));
    await kept[0];

    expect(bucket.delete).toHaveBeenCalledTimes(1);
    expect(await listObjectKeys()).toEqual([]);
  });

  it('answers 503 and removes every written file when storage fails', async () => {
    const failure = new Error('R2 is down');
    const logError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const keys: string[] = [];
    const bucket = newBucket(async (key, value) => {
      keys.push(key);
      await env.ATTACHMENTS.put(key, value);
      if (keys.length === 2) {
        throw failure;
      }
    });

    const { response, messages } = await submitStream(
      [newBody(), newAttachment(fileStub.text), newAttachment(fileStub.text)],
      { bucket },
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ message: 'Submit unavailable' });
    expect(bucket.delete).toHaveBeenCalledWith(keys);
    expect(await listObjectKeys()).toEqual([]);
    expect(messages).toEqual([]);
    expect(logError).toHaveBeenCalledWith(failure);
  });
});
