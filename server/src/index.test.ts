import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import sut from './index.js';
import { prodBindings } from './test/gateway.js';

const fetchFrom = async (path: string, bindings: Env = env) => {
  const ctx = createExecutionContext();
  const response = await sut.fetch(new Request(`https://feedback.futo.tech${path}`), bindings, ctx);
  await waitOnExecutionContext(ctx);
  return response;
};

describe('worker', () => {
  const logError = vi.spyOn(console, 'error').mockImplementation(() => {});

  afterEach(() => {
    logError.mockClear();
  });

  describe('GET /health', () => {
    it('returns ok', async () => {
      const response = await fetchFrom('/health');

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ status: 'ok' });
    });
  });

  describe('GET /v1/config', () => {
    it('returns the registered projects in registry order', async () => {
      const response = await fetchFrom('/v1/config');

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        projects: [
          {
            id: 'immich',
            name: 'Immich',
            policyUrl: 'https://immich.app/privacy-policy',
            repository: 'immich-app/immich',
            kinds: [
              { id: 'datetime', name: 'Date and time' },
              { id: 'geocoding', name: 'Reverse geocoding' },
              { id: 'diagnostics', name: 'Diagnostics' },
            ],
          },
          {
            id: 'futo-notes',
            name: 'FUTO Notes',
            policyUrl: 'https://notes.futo.tech/privacy',
            repository: 'futo-org/futo-notes',
            kinds: [],
          },
        ],
        turnstileSiteKey: '1x00000000000000000000AA',
      });
    });
  });

  describe('unknown route', () => {
    it('returns not found as json', async () => {
      const response = await fetchFrom('/missing');

      expect(response.status).toBe(404);
      expect(response.headers.get('content-type')).toContain('application/json');
      expect(await response.json()).toEqual({ message: 'Not found' });
    });
  });

  describe('unexpected error', () => {
    it('returns a generic 500 and logs the error', async () => {
      const failure = new Error('secret detail');
      const bindings = {
        get ENVIRONMENT(): string {
          throw failure;
        },
      } as Env;

      const response = await fetchFrom('/health', bindings);

      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ message: 'Internal server error' });
      expect(logError).toHaveBeenCalledWith(failure);
    });
  });

  describe('environment', () => {
    const prod = { ...env, ...prodBindings };
    const httpIssuer = { OIDC_ISSUER: 'http://localhost:9180/staff' };

    it.each([
      ['development with test keys and an http issuer', { ...env, ENVIRONMENT: 'development', ...httpIssuer }],
      ['dev with test keys', { ...env, ENVIRONMENT: 'dev' }],
      ['prod', prod],
    ])('accepts %s', async (_, bindings) => {
      const response = await fetchFrom('/health', bindings);

      expect(response.status).toBe(200);
      expect(logError).not.toHaveBeenCalled();
    });

    it.each([
      ['dev with an http issuer', 'OIDC_ISSUER', { ...env, ENVIRONMENT: 'dev', ...httpIssuer }],
      ['prod with an http issuer', 'OIDC_ISSUER', { ...prod, ...httpIssuer }],
      ['prod with a test site key', 'TURNSTILE_SITE_KEY', { ...prod, TURNSTILE_SITE_KEY: '1x00000000000000000000AA' }],
      [
        'prod with a test site key that asks',
        'TURNSTILE_SITE_KEY',
        { ...prod, TURNSTILE_SITE_KEY: '3x00000000000000000000FF' },
      ],
      [
        'prod with a test secret',
        'TURNSTILE_SECRET_KEY',
        { ...prod, TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA' },
      ],
    ])('rejects %s and logs the setting', async (_, setting, bindings) => {
      const response = await fetchFrom('/health', bindings);

      expect(response.status).toBe(500);
      expect(logError).toHaveBeenCalledWith(
        expect.objectContaining({ issues: [expect.objectContaining({ path: [setting] })] }),
      );
    });

    it.each([
      'DEAD_LETTER_QUEUE',
      'TURNSTILE_SITE_KEY',
      'TURNSTILE_SECRET_KEY',
      'OIDC_ISSUER',
      'OIDC_CLIENT_ID',
      'OIDC_CLIENT_SECRET',
    ])('rejects a missing %s', async (name) => {
      const response = await fetchFrom('/health', { ...env, [name]: undefined });

      expect(response.status).toBe(500);
    });

    it.each(['production', ''])('rejects %j', async (environment) => {
      const response = await fetchFrom('/health', { ...env, ENVIRONMENT: environment });

      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ message: 'Internal server error' });
    });
  });
});
