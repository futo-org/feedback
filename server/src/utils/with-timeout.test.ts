import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withTimeout } from './with-timeout.js';

describe(withTimeout.name, () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns the answer and stops the timer', async () => {
    const answer = await withTimeout(Promise.resolve('answer'), 3000);

    expect(answer).toBe('answer');

    expect(vi.getTimerCount()).toBe(0);
  });

  it('passes a failure on and stops the timer', async () => {
    const failure = Promise.reject(new Error('disk full'));

    await expect(withTimeout(failure, 3000)).rejects.toThrow('disk full');

    expect(vi.getTimerCount()).toBe(0);
  });

  it('waits until the limit, then fails', async () => {
    const answer = withTimeout(new Promise(() => {}), 3000);
    const failure = expect(answer).rejects.toThrow('No answer within 3000 ms');

    await vi.advanceTimersByTimeAsync(2999);
    expect(vi.getTimerCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(1);
    await failure;
  });
});
