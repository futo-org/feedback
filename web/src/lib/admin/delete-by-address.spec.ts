import { FeedbackStatus } from '@futo-org/feedback-sdk';
import { describe, expect, it, vi } from 'vitest';
import { deleteAllFrom, toDeletedMessage, toDeletePrompt } from './delete-by-address.js';
import { defaultFeedbackFilter, type FeedbackFilter } from './filter.js';

const clientIp = '192.0.2.7';

const everyStatus: FeedbackFilter = { ...defaultFeedbackFilter, status: null, clientIp };

const warning = 'Several people can share one address. This cannot be undone.';

describe('deleteAllFrom', () => {
  it('repeats until nothing is left and returns the total', async () => {
    const deletePage = vi
      .fn()
      .mockResolvedValueOnce({ deleted: 100, hasMore: true })
      .mockResolvedValueOnce({ deleted: 100, hasMore: true })
      .mockResolvedValueOnce({ deleted: 7, hasMore: false });

    expect(await deleteAllFrom('192.0.2.7', deletePage)).toBe(207);

    expect(deletePage.mock.calls).toEqual([
      [{ clientIp: '192.0.2.7' }],
      [{ clientIp: '192.0.2.7' }],
      [{ clientIp: '192.0.2.7' }],
    ]);
  });

  it('stops at the first failure', async () => {
    const failure = new RangeError('Unavailable');
    const deletePage = vi.fn().mockResolvedValueOnce({ deleted: 100, hasMore: true }).mockRejectedValueOnce(failure);

    await expect(deleteAllFrom('192.0.2.7', deletePage)).rejects.toBe(failure);

    expect(deletePage).toHaveBeenCalledTimes(2);
  });
});

describe('toDeletedMessage', () => {
  it.each([
    [0, '0 reports deleted'],
    [1, '1 report deleted'],
    [207, '207 reports deleted'],
  ])('says how many reports %i is', (count, message) => {
    expect(toDeletedMessage(count)).toBe(message);
  });
});

describe('toDeletePrompt', () => {
  it.each([
    { count: 2, prompt: `This deletes all 2 reports from 192.0.2.7. ${warning}` },
    { count: 1, prompt: `This deletes the only report from 192.0.2.7. ${warning}` },
  ])('counts the $count listed when they are all of them', ({ count, prompt }) => {
    expect(
      toDeletePrompt(clientIp, { projectId: null, filter: everyStatus, cursors: [] }, { count, hasMore: false }),
    ).toBe(prompt);
  });

  it('says more than a page when there is a next page', () => {
    expect(
      toDeletePrompt(clientIp, { projectId: null, filter: everyStatus, cursors: [] }, { count: 50, hasMore: true }),
    ).toBe(`This deletes more than 50 reports from 192.0.2.7. ${warning}`);
  });

  it.each([
    { title: 'another filter hides some', filter: { ...everyStatus, status: FeedbackStatus.Open }, cursors: [] },
    { title: 'the page is a later one', filter: everyStatus, cursors: ['a'] },
  ])('gives no count when $title', ({ filter, cursors }) => {
    expect(toDeletePrompt(clientIp, { projectId: null, filter, cursors }, { count: 2, hasMore: false })).toBe(
      `This deletes every report from 192.0.2.7, including the ones not listed here. ${warning}`,
    );
  });

  it('offers nothing when the address has no reports', () => {
    expect(
      toDeletePrompt(clientIp, { projectId: null, filter: everyStatus, cursors: [] }, { count: 0, hasMore: false }),
    ).toBeNull();
  });
});
