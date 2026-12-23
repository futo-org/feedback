import { describe, expect, it } from 'vitest';
import { getRetryDelaySeconds } from './retry.js';

describe(getRetryDelaySeconds.name, () => {
  it.each([
    [1, 30],
    [2, 60],
    [3, 120],
    [4, 240],
    [5, 300],
    [100, 300],
  ])('after attempt %i waits %i seconds', (attempts, seconds) => {
    expect(getRetryDelaySeconds(attempts)).toBe(seconds);
  });
});
