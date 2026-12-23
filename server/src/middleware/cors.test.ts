import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { submit, submitJson } from '../test/delivery.js';
import { fakeSiteverify, newClientIp, newSubmit, request, uuidV7 } from '../test/helpers.js';

const origin = 'https://photos.example.com';

const allowedOriginOf = ({ headers }: Response) => headers.get('access-control-allow-origin');

describe('submits from another site', () => {
  beforeEach(() => {
    fakeSiteverify();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ['a website', origin],
    ['a server on the local network', 'http://192.168.1.10:2283'],
    ['an opaque origin', 'null'],
  ])('are stored without a token from %s', async (_, origin) => {
    const response = await submit(JSON.stringify(newSubmit({ turnstileToken: undefined })), { headers: { origin } });

    expect(response.status).toBe(201);
    expect(allowedOriginOf(response)).toBe('*');
    expect(await response.json()).toEqual({ id: expect.stringMatching(uuidV7) });
  });

  it('can read why a report was refused', async () => {
    const response = await submit('junk', { headers: { origin } });

    expect(response.status).toBe(400);
    expect(allowedOriginOf(response)).toBe('*');
    expect(await response.json()).toEqual({ message: 'Invalid JSON' });
  });

  it('can read that they sent too many', async () => {
    const ip = newClientIp();
    for (let index = 0; index < 5; index++) {
      await submitJson(newSubmit(), { ip });
    }

    const response = await submit(JSON.stringify(newSubmit()), { ip, headers: { origin } });

    expect(response.status).toBe(429);
    expect(allowedOriginOf(response)).toBe('*');
  });

  it('may send JSON', async () => {
    const response = await request('/v1/submit', {
      method: 'OPTIONS',
      headers: {
        origin,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type',
      },
    });

    expect(response.status).toBe(204);
    expect(Object.fromEntries(response.headers)).toMatchObject({
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'POST',
      'access-control-allow-headers': 'content-type',
      'access-control-max-age': '86400',
    });
    expect(response.headers.has('access-control-allow-credentials')).toBe(false);
  });
});

it.each(['/v1/config', '/v1/feedback', '/v1/auth/status', '/v1/unknown'])(
  '%s cannot be read by another site',
  async (path) => {
    const response = await request(path, { headers: { origin } });

    expect(allowedOriginOf(response)).toBeNull();
  },
);
