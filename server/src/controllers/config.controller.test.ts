import { describe, expect, it } from 'vitest';
import { request } from '../test/helpers.js';

describe('config', () => {
  it('is kept by the browser for five minutes', async () => {
    const response = await request('/v1/config');

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('public, max-age=300');
  });
});
