import { executeMutation, queryClient } from '#lib/queries/client.js';
import { FeedbackStatus } from '@futo-org/feedback-sdk';
import { toastManager } from '@immich/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteFeedbackByAddressMutation, deleteFeedbackMutation, updateFeedbackMutation } from './feedback.query.js';
import { searchProjectsQuery } from './project.query.js';

const id = 'report-1';

const isStale = () => queryClient.getQueryState(searchProjectsQuery().queryKey)?.isInvalidated;

const loadProjects = async (reply: () => Response) => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(Response.json([]))
      .mockImplementation(async () => reply()),
  );
  await queryClient.query(searchProjectsQuery());
};

describe('open report counts', () => {
  beforeEach(() => {
    vi.spyOn(toastManager, 'primary').mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    queryClient.clear();
    vi.unstubAllGlobals();
  });

  it('are kept while nothing changes', async () => {
    await loadProjects(() => Response.json({}));

    expect(isStale()).toBe(false);
  });

  it('are loaded again after a status change', async () => {
    await loadProjects(() => Response.json({ id }));

    await executeMutation(updateFeedbackMutation, [id, { status: FeedbackStatus.Open }]);

    expect(isStale()).toBe(true);
  });

  it('are loaded again after a delete', async () => {
    await loadProjects(() => new Response(null, { status: 204 }));

    await executeMutation(deleteFeedbackMutation, [id]);

    expect(isStale()).toBe(true);
  });

  it('are loaded again after a delete by address', async () => {
    await loadProjects(() => Response.json({ deleted: 2, hasMore: false }));

    await executeMutation(deleteFeedbackByAddressMutation, ['192.0.2.7']);

    expect(isStale()).toBe(true);
  });
});
