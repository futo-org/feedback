import { CloseReason } from '@futo-org/feedback-sdk';
import { describe, expect, it, vi } from 'vitest';
import { resolveFeedback } from './feedback-resolve.js';

const id = 'fb_1';
const closed = { id, status: 'closed', closeReason: 'duplicate' };

const newApi = () => ({
  updateFeedback: vi.fn().mockResolvedValue(closed),
  createComment: vi.fn().mockResolvedValue({ id: 'c_1' }),
});

describe('resolveFeedback', () => {
  it('closes with the reason, then adds the comment', async () => {
    const api = newApi();
    const comment = 'Same as https://github.com/immich-app/immich/issues/2';

    expect(await resolveFeedback(api, id, { closeReason: CloseReason.Duplicate, comment })).toBe(closed);

    expect(api.updateFeedback.mock.calls).toEqual([[id, { status: 'closed', closeReason: 'duplicate' }]]);
    expect(api.createComment.mock.calls).toEqual([[id, { body: comment }]]);
    expect(api.updateFeedback.mock.invocationCallOrder[0]).toBeLessThan(api.createComment.mock.invocationCallOrder[0]);
  });

  it.each(['', '  \n\t '])('adds no comment for %j', async (comment) => {
    const api = newApi();

    await resolveFeedback(api, id, { closeReason: CloseReason.Resolved, comment });

    expect(api.updateFeedback.mock.calls).toEqual([[id, { status: 'closed', closeReason: 'resolved' }]]);
    expect(api.createComment).not.toHaveBeenCalled();
  });

  it('adds no comment when closing fails', async () => {
    const failure = new RangeError('Unavailable');
    const api = newApi();
    api.updateFeedback.mockReset().mockRejectedValue(failure);

    await expect(resolveFeedback(api, id, { closeReason: CloseReason.Spam, comment: 'Junk' })).rejects.toBe(failure);

    expect(api.createComment).not.toHaveBeenCalled();
  });
});
