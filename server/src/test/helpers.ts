import { env, exports } from 'cloudflare:workers';
import { expect } from 'vitest';
import { fakeFetch } from './fake-fetch.js';

export const uuidV7 = /^[\da-f]{8}-[\da-f]{4}-7[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;

export const isoUtcMillis = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export const sha256Hex = async (value: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');

export const expectValidationError = async (response: Response, path: string) => {
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({
    message: 'Validation failed',
    errors: [{ path, message: expect.any(String) }],
  });
};

export const SiteverifyStub = {
  Url: 'https://challenges.cloudflare.com/turnstile/v0/siteverify',
  Secret: '1x0000000000000000000000000000000AA',
  ProdSecret: '0x4AAAAAAA-secret-key',
  ValidToken: 'valid-token',
};

export const newSiteverify = () => {
  type SiteverifyCall = { secret: string | null; response: string | null; remoteip: string | null };
  const calls: SiteverifyCall[] = [];
  const handle = async (request: Request) => {
    if (request.url !== SiteverifyStub.Url || request.method !== 'POST') {
      return undefined;
    }

    const form = await request.formData();
    const call = {
      secret: form.get('secret') as string | null,
      response: form.get('response') as string | null,
      remoteip: form.get('remoteip') as string | null,
    };
    calls.push(call);
    if (call.secret !== SiteverifyStub.Secret && call.secret !== SiteverifyStub.ProdSecret) {
      return Response.json({ success: false, 'error-codes': ['invalid-input-secret'] });
    }

    return call.response === SiteverifyStub.ValidToken
      ? Response.json({ success: true, 'error-codes': [] })
      : Response.json({ success: false, 'error-codes': ['invalid-input-response'] });
  };
  return { calls, handle };
};

export const fakeSiteverify = () => {
  const siteverify = newSiteverify();
  return { calls: siteverify.calls, spy: fakeFetch(siteverify) };
};

export const newClientIp = () => {
  const [a, b, c, d] = crypto.getRandomValues(new Uint16Array(4));
  return `2001:db8:${[a, b, c, d].map((part) => part.toString(16)).join(':')}::1`;
};

export const getFeedbackRow = (id: string) =>
  env.DB.prepare('SELECT * FROM feedback WHERE id = ?1').bind(id).first<Record<string, unknown>>();

export const countFeedback = async () => {
  const row = await env.DB.prepare('SELECT COUNT(*) AS count FROM feedback').first<{ count: number }>();
  return row?.count;
};

export const request = (path: string, init?: RequestInit): Promise<Response> =>
  exports.default.fetch(`https://feedback.futo.tech${path}`, init);

export const newSubmit = (overrides: Record<string, unknown> = {}) => ({
  project: 'immich',
  category: 'bug',
  title: 'Upload fails',
  description: 'The upload button does nothing.',
  turnstileToken: SiteverifyStub.ValidToken,
  ...overrides,
});

export const dateTimeDataStub = {
  version: 1,
  fileName: 'IMG_0001.jpg',
  fileType: 'JPEG',
  evidence: {
    tags: { DateTimeOriginal: '2024:06:01 14:30:00', OffsetTimeOriginal: '+02:00', ImageWidth: 4032 },
    sidecarTags: { DateTimeOriginal: '2024:06:01 14:30:00' },
    file: {
      createdAt: '2024-06-01T12:30:00.000Z',
      modifiedAt: '2024-06-01T12:30:00+00:00',
      birthtime: null,
    },
  },
  result: {
    engine: '@immich/exif 0.1.0',
    dateTimeOriginal: '2024-06-01T14:30:00+02:00',
    localDateTime: '2024-06-01T14:30:00+02:00',
    timeZone: 'Europe/Paris',
    dateSource: 'DateTimeOriginal',
    timeZoneSource: 'OffsetTimeOriginal',
    dateConfidence: 'high',
    timeZoneConfidence: 'medium',
  },
  previous: { dateTimeOriginal: '2024-06-01T14:30:00Z', localDateTime: '2024-06-01T14:30:00Z', timeZone: null },
  verdict: 'new-correct',
  expected: null,
};
