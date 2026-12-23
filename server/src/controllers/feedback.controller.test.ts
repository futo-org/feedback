import { newGeocodingData } from '@futo-org/feedback-sdk/test/stubs';
import { submit, submitJson } from '../test/delivery.js';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { submitForm } from '../test/attachments.js';
import {
  countFeedback,
  dateTimeDataStub,
  expectValidationError,
  fakeSiteverify,
  getFeedbackRow,
  isoUtcMillis,
  newClientIp,
  newSubmit,
  SiteverifyStub,
  uuidV7,
} from '../test/helpers.js';

const paddedTo = (bytes: number) => {
  const { length } = JSON.stringify(newSubmit({ description: '' }));
  return JSON.stringify(newSubmit({ description: 'x'.repeat(bytes - length) }));
};

describe('POST /v1/submit', () => {
  let siteverify: ReturnType<typeof fakeSiteverify>;

  beforeEach(() => {
    siteverify = fakeSiteverify();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('stores every field and returns the new id', async () => {
    const ip = newClientIp();

    const response = await submitJson(
      newSubmit({
        appVersion: '2.4.0',
        platform: 'android',
        contactEmail: 'user@example.com',
        traceId: 'trace-123',
      }),
      { ip },
    );

    expect(response.status).toBe(201);
    const { id } = await response.json<{ id: string }>();
    expect(id).toMatch(uuidV7);
    const row = await getFeedbackRow(id);
    expect(row).toEqual({
      id,
      project: 'immich',
      category: 'bug',
      title: 'Upload fails',
      description: 'The upload button does nothing.',
      app_version: '2.4.0',
      platform: 'android',
      contact_email: 'user@example.com',
      trace_id: 'trace-123',
      client_ip: ip,
      kind: null,
      status: 'open',
      close_reason: null,
      closed_at: null,
      read_at: null,
      created_at: expect.stringMatching(isoUtcMillis),
      updated_at: row?.created_at,
      deleted_at: null,
      seq: expect.any(Number),
      update_seq: expect.any(Number),
    });
    expect(siteverify.calls).toEqual([
      { secret: SiteverifyStub.Secret, response: SiteverifyStub.ValidToken, remoteip: ip },
    ]);
  });

  it.each([
    ['text that is no address', 'not-an-address'],
    ['two addresses', '203.0.113.7, 198.51.100.7'],
    ['an address with a zone', 'fe80::1%eth0'],
  ])('stores no address for %s', async (_, ip) => {
    const response = await submitJson(newSubmit(), { ip });

    expect(response.status).toBe(201);
    const { id } = await response.json<{ id: string }>();
    expect(await getFeedbackRow(id)).toMatchObject({ client_ip: null });
    expect(siteverify.calls).toEqual([
      { secret: SiteverifyStub.Secret, response: SiteverifyStub.ValidToken, remoteip: null },
    ]);
  });

  it('gives each new report the next change sequence', async () => {
    const first = await submitJson(newSubmit());
    const second = await submitJson(newSubmit());

    const { id: firstId } = await first.json<{ id: string }>();
    const { id: secondId } = await second.json<{ id: string }>();
    const firstRow = await getFeedbackRow(firstId);
    const secondRow = await getFeedbackRow(secondId);
    expect(secondRow?.update_seq).toBe(Number(firstRow?.update_seq) + 1);
  });

  it('stores title and description trimmed', async () => {
    const response = await submitJson(newSubmit({ title: '  Upload fails  ', description: '\n Steps \n' }));

    const { id } = await response.json<{ id: string }>();
    expect(await getFeedbackRow(id)).toMatchObject({ title: 'Upload fails', description: 'Steps' });
  });

  it.each([
    ['absent', {}],
    ['null', { appVersion: null, platform: null, contactEmail: null, traceId: null }],
  ])('stores null for optional fields that are %s', async (_, optional) => {
    const response = await submitJson(newSubmit(optional));

    expect(response.status).toBe(201);
    const { id } = await response.json<{ id: string }>();
    expect(await getFeedbackRow(id)).toMatchObject({
      app_version: null,
      platform: null,
      contact_email: null,
      trace_id: null,
    });
  });

  it('rejects an unknown project', async () => {
    const before = await countFeedback();

    const response = await submitJson(newSubmit({ project: 'unknown' }));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ message: 'Unknown project' });
    expect(await countFeedback()).toBe(before);
    expect(siteverify.spy).not.toHaveBeenCalled();
  });

  it.each([
    ['a missing project', { project: undefined }, 'project'],
    ['a project that is not a string', { project: 1 }, 'project'],
    ['a missing category', { category: undefined }, 'category'],
    ['an unknown category', { category: 'praise' }, 'category'],
    ['an empty title', { title: '' }, 'title'],
    ['a title under 3 characters', { title: 'ab' }, 'title'],
    ['a title under 3 characters once trimmed', { title: '  ab  ' }, 'title'],
    ['a title over 200 characters', { title: 'x'.repeat(201) }, 'title'],
    ['a missing description', { description: undefined }, 'description'],
    ['a null description', { description: null }, 'description'],
    ['a correction without a kind', { category: 'correction' }, 'kind'],
    ['an empty description', { description: '' }, 'description'],
    ['a blank description', { description: ' '.repeat(3) }, 'description'],
    ['a description over 10000 characters', { description: 'x'.repeat(10_001) }, 'description'],
    ['an empty app version', { appVersion: '' }, 'appVersion'],
    ['an app version over 64 characters', { appVersion: 'x'.repeat(65) }, 'appVersion'],
    ['an empty platform', { platform: '' }, 'platform'],
    ['an unknown platform', { platform: 'linux' }, 'platform'],
    ['an empty contact email', { contactEmail: '' }, 'contactEmail'],
    ['a contact email that is not an email', { contactEmail: 'user' }, 'contactEmail'],
    ['a contact email over 320 characters', { contactEmail: `${'x'.repeat(309)}@example.com` }, 'contactEmail'],
    ['an empty trace id', { traceId: '' }, 'traceId'],
    ['a trace id over 128 characters', { traceId: 'x'.repeat(129) }, 'traceId'],
    ['an empty turnstile token', { turnstileToken: '' }, 'turnstileToken'],
    ['a turnstile token over 2048 characters', { turnstileToken: 'x'.repeat(2049) }, 'turnstileToken'],
    ['an unknown key', { extra: true }, 'extra'],
  ])('rejects %s', async (_, overrides, path) => {
    const before = await countFeedback();

    const response = await submitJson(newSubmit(overrides));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      message: 'Validation failed',
      errors: [{ path, message: expect.any(String) }],
    });
    expect(await countFeedback()).toBe(before);
    expect(siteverify.spy).not.toHaveBeenCalled();
  });

  it('names at most 20 fields in a validation failure', async () => {
    const extras = Object.fromEntries(Array.from({ length: 21 }, (_, index) => [`extra${index}`, true]));

    const response = await submitJson(newSubmit(extras));

    expect(response.status).toBe(400);
    const { errors } = await response.json<{ errors: unknown[] }>();
    expect(errors).toHaveLength(20);
  });

  it.each([
    ['malformed JSON', '{"project":'],
    ['an empty body', ''],
    ['an array', '[]'],
    ['null', 'null'],
    ['a string', '"feedback"'],
  ])('rejects %s as invalid JSON', async (_, body) => {
    const response = await submit(body);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ message: 'Invalid JSON' });
    expect(siteverify.spy).not.toHaveBeenCalled();
  });

  it('reads a body of exactly 512 KiB', async () => {
    const response = await submit(paddedTo(512 * 1024));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ message: 'Validation failed' });
  });

  it('rejects a body over 512 KiB', async () => {
    const before = await countFeedback();

    const response = await submit(paddedTo(512 * 1024 + 1));

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ message: 'Payload too large' });
    expect(await countFeedback()).toBe(before);
    expect(siteverify.spy).not.toHaveBeenCalled();
  });

  it('rejects a declared content length over 512 KiB before reading the body', async () => {
    const empty = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.close();
      },
    });

    const response = await submit(empty, { headers: { 'Content-Length': String(512 * 1024 + 1) } });

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ message: 'Payload too large' });
  });

  it('rejects a streamed body over 512 KiB without a content length', async () => {
    const chunk = new TextEncoder().encode('x'.repeat(64 * 1024));
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let index = 0; index < 9; index++) {
          controller.enqueue(chunk);
        }
        controller.close();
      },
    });

    const response = await submit(body);

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ message: 'Payload too large' });
  });

  it.each([
    ['absent', undefined],
    ['null', null],
  ])('stores a report without asking turnstile when the token is %s', async (_, turnstileToken) => {
    const response = await submitJson(newSubmit({ turnstileToken }));

    expect(response.status).toBe(201);
    const { id } = await response.json<{ id: string }>();
    expect(await getFeedbackRow(id)).toMatchObject({ title: 'Upload fails' });
    expect(siteverify.spy).not.toHaveBeenCalled();
  });

  it('stores nothing when turnstile rejects the token', async () => {
    const before = await countFeedback();

    const response = await submitJson(newSubmit({ turnstileToken: 'forged-token' }));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ message: 'Verification failed' });
    expect(await countFeedback()).toBe(before);
  });

  it.each([
    ['answers 5xx', () => Promise.resolve(new Response('upstream error', { status: 502 }))],
    ['cannot be reached', () => Promise.reject(new TypeError('Network connection lost.'))],
  ])('stores nothing when siteverify %s', async (_, answer) => {
    siteverify.spy.mockImplementationOnce(answer);
    const before = await countFeedback();

    const response = await submitJson(newSubmit());

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ message: 'Verification unavailable' });
    expect(await countFeedback()).toBe(before);
  });

  it.each([
    ['with a token', {}, 5],
    ['without a token', { turnstileToken: undefined }, 0],
  ])('limits one client %s to 5 requests a minute', async (_, overrides, verifications) => {
    const ip = newClientIp();
    const statuses: number[] = [];
    for (let index = 0; index < 5; index++) {
      const { status } = await submitJson(newSubmit(overrides), { ip });
      statuses.push(status);
    }
    expect(statuses).toEqual([201, 201, 201, 201, 201]);
    const before = await countFeedback();

    const response = await submitJson(newSubmit(overrides), { ip });

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ message: 'Too many requests' });
    expect(await countFeedback()).toBe(before);
    expect(siteverify.calls).toHaveLength(verifications);
    const otherClient = await submitJson(newSubmit(overrides));
    expect(otherClient.status).toBe(201);
  });

  it('limits one IPv6 /64 to 5 requests a minute', async () => {
    const prefix = newClientIp().split(':').slice(0, 4).join(':');
    for (let index = 1; index <= 5; index++) {
      const { status } = await submitJson(newSubmit(), { ip: `${prefix}::${index}` });
      expect(status).toBe(201);
    }

    const response = await submitJson(newSubmit(), { ip: `${prefix}:ffff::6` });

    expect(response.status).toBe(429);
  });

  describe('nested data', () => {
    const newNestedBody = (levels: number) => {
      const data = { ...dateTimeDataStub, evidence: { ...dateTimeDataStub.evidence, tags: { Nested: 'nested' } } };
      const nested = '['.repeat(levels - 4) + ']'.repeat(levels - 4);
      return JSON.stringify(newSubmit({ kind: 'datetime', data })).replace('"nested"', () => nested);
    };

    it('accepts 32 levels', async () => {
      const response = await submit(newNestedBody(32));

      expect(response.status).toBe(201);
    });

    it.each([33, 1000, 100_000])('rejects %i levels', async (levels) => {
      const response = await submit(newNestedBody(levels));

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ message: 'JSON nested too deep' });
      expect(siteverify.calls).toHaveLength(0);
    });

    it('rejects 33 levels in a multipart body', async () => {
      const response = await submitForm([['body', newNestedBody(33)]]);

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ message: 'JSON nested too deep' });
    });
  });

  it.each([
    ['1e999', '1e999'],
    ['-1e999 inside other data', '{"evidence":[{"offset":-1e999}]}'],
  ])('rejects data with the number %s', async (_, data) => {
    const body = JSON.stringify(newSubmit({ kind: 'datetime', data: 'number' })).replace('"number"', () => data);

    const response = await submit(body);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ message: 'JSON number out of range' });
    expect(siteverify.calls).toHaveLength(0);
  });

  describe('typed data', () => {
    type DateTimeData = typeof dateTimeDataStub;

    const newDateTimeData = (change: (data: DateTimeData) => void = () => {}) => {
      const data = structuredClone(dateTimeDataStub);
      change(data);
      return data;
    };

    const newTypedSubmit = (data: unknown) => newSubmit({ kind: 'datetime', data });

    it('stores the kind and the exact data JSON', async () => {
      const response = await submitJson(newTypedSubmit(dateTimeDataStub));

      expect(response.status).toBe(201);
      const { id } = await response.json<{ id: string }>();
      expect(await getFeedbackRow(id)).toMatchObject({ kind: 'datetime' });
      const object = await env.ATTACHMENTS.get(`feedback/${id}/data.json`);
      expect(await object?.text()).toBe(JSON.stringify(dateTimeDataStub));
      expect(object?.httpMetadata).toEqual({ contentType: 'application/json' });
    });

    it('accepts both-wrong with an expected local datetime', async () => {
      const data = newDateTimeData((data) => {
        Object.assign(data, {
          verdict: 'both-wrong',
          expected: { localDateTime: '2024-06-01T15:30:00.000', timeZone: 'Europe/London' },
        });
      });

      const response = await submitJson(newTypedSubmit(data));

      expect(response.status).toBe(201);
    });

    it.each([
      ['absent', { data: dateTimeDataStub }],
      ['null', { kind: null, data: dateTimeDataStub }],
    ])('rejects data when the kind is %s', async (_, typed) => {
      const before = await countFeedback();

      const response = await submitJson(newSubmit(typed));

      await expectValidationError(response, 'data');
      expect(await countFeedback()).toBe(before);
    });

    it.each([
      ['absent', { kind: 'datetime' }],
      ['null', { kind: 'datetime', data: null }],
      ['absent for an unlisted kind', { kind: 'location' }],
    ])('rejects a kind when the data is %s', async (_, typed) => {
      const response = await submitJson(newSubmit(typed));

      await expectValidationError(response, 'data');
    });

    it.each([
      ['a kind the project does not list', { project: 'immich', kind: 'location' }],
      ['a kind another project lists', { project: 'futo-notes', kind: 'datetime' }],
    ])('rejects %s', async (_, typed) => {
      const before = await countFeedback();

      const response = await submitJson(newSubmit({ ...typed, data: dateTimeDataStub }));

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ message: 'Unknown kind' });
      expect(await countFeedback()).toBe(before);
      expect(siteverify.spy).not.toHaveBeenCalled();
    });

    it.each<[string, (data: DateTimeData) => void, string]>([
      ['a version other than 1', (data) => Object.assign(data, { version: 2 }), 'data.version'],
      ['an empty file name', (data) => Object.assign(data, { fileName: '' }), 'data.fileName'],
      [
        'a file name over 255 characters',
        (data) => Object.assign(data, { fileName: 'x'.repeat(256) }),
        'data.fileName',
      ],
      [
        'a file type over 100 characters',
        (data) => Object.assign(data, { fileType: 'x'.repeat(101) }),
        'data.fileType',
      ],
      [
        'more than 300 tags',
        (data) =>
          Object.assign(data.evidence, {
            tags: Object.fromEntries(Array.from({ length: 301 }, (_, i) => [`Tag${i}`, i])),
          }),
        'data.evidence.tags',
      ],
      [
        'more than 300 sidecar tags',
        (data) =>
          Object.assign(data.evidence, {
            sidecarTags: Object.fromEntries(Array.from({ length: 301 }, (_, i) => [`Tag${i}`, i])),
          }),
        'data.evidence.sidecarTags',
      ],
      [
        'a tag name over 64 characters',
        (data) => Object.assign(data.evidence, { tags: { ['T'.repeat(65)]: 1 } }),
        `data.evidence.tags.${'T'.repeat(65)}`,
      ],
      [
        'a file time that is not a datetime',
        (data) => Object.assign(data.evidence.file, { createdAt: 'yesterday' }),
        'data.evidence.file.createdAt',
      ],
      [
        'a file time without an offset',
        (data) => Object.assign(data.evidence.file, { modifiedAt: '2024-06-01T12:30:00' }),
        'data.evidence.file.modifiedAt',
      ],
      [
        'a result datetime without an offset',
        (data) => Object.assign(data.result, { dateTimeOriginal: '2024-06-01T14:30:00' }),
        'data.result.dateTimeOriginal',
      ],
      [
        'a previous datetime that is only a date',
        (data) => Object.assign(data.previous, { localDateTime: '2024-06-01' }),
        'data.previous.localDateTime',
      ],
      [
        'an unknown confidence',
        (data) => Object.assign(data.result, { dateConfidence: 'certain' }),
        'data.result.dateConfidence',
      ],
      ['an unknown verdict', (data) => Object.assign(data, { verdict: 'unsure' }), 'data.verdict'],
      ['both-wrong without expected', (data) => Object.assign(data, { verdict: 'both-wrong' }), 'data.expected'],
      [
        'an expected datetime with an offset',
        (data) =>
          Object.assign(data, {
            verdict: 'both-wrong',
            expected: { localDateTime: '2024-06-01T15:30:00Z', timeZone: null },
          }),
        'data.expected.localDateTime',
      ],
      ['an unknown key', (data) => Object.assign(data, { extra: true }), 'data.extra'],
      ['an unknown nested key', (data) => Object.assign(data.evidence.file, { size: 1 }), 'data.evidence.file.size'],
    ])('rejects %s', async (_, change, path) => {
      const before = await countFeedback();

      const response = await submitJson(newTypedSubmit(newDateTimeData(change)));

      await expectValidationError(response, path);
      expect(await countFeedback()).toBe(before);
      expect(siteverify.spy).not.toHaveBeenCalled();
    });

    it('rejects data over 256 KiB', async () => {
      const data = newDateTimeData((data) => {
        Object.assign(data.evidence, { tags: { MakerNote: 'x'.repeat(256 * 1024) } });
      });

      const response = await submitJson(newTypedSubmit(data));

      await expectValidationError(response, 'data');
    });

    describe('corrections', () => {
      const newCorrection = (overrides: Record<string, unknown> = {}) =>
        newSubmit({ category: 'correction', kind: 'geocoding', data: newGeocodingData(), ...overrides });

      it.each([
        ['absent', undefined],
        ['null', null],
      ])('stores a description of the data when it is %s', async (_, description) => {
        const response = await submitJson(newCorrection({ title: undefined, description }));

        expect(response.status).toBe(201);
        const { id } = await response.json<{ id: string }>();
        expect(await getFeedbackRow(id)).toMatchObject({
          category: 'correction',
          kind: 'geocoding',
          title: 'Correction from immich',
          description:
            'Expected: New York, New York, United States. Actual: Hoboken, New Jersey, United States. Location: 40.7128, -74.006.',
        });
      });

      it('keeps the given description', async () => {
        const response = await submitJson(newCorrection({ description: 'Wrong side of the river.' }));

        expect(response.status).toBe(201);
        const { id } = await response.json<{ id: string }>();
        expect(await getFeedbackRow(id)).toMatchObject({ description: 'Wrong side of the river.' });
      });

      it.each([
        ['a latitude over 90', { input: { latitude: 91, longitude: 0 } }, 'data.input.latitude'],
        ['nothing expected', { expected: { country: null, state: null, city: null } }, 'data.expected'],
        ['an unknown field', { extra: true }, 'data.extra'],
      ])('rejects %s', async (_, overrides, path) => {
        const response = await submitJson(newCorrection({ data: newGeocodingData(overrides) }));

        await expectValidationError(response, path);
      });
    });
  });
});
