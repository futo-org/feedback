import { queryClient } from '#lib/queries/client.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { load } from './+page.js';

const newEvent = (project: string, search: string) => {
  const config = {
    projects: [
      { id: 'immich', name: 'Immich', policyUrl: 'https://immich.app/privacy-policy', repository: null, kinds: [] },
    ],
    turnstileSiteKey: 'key',
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => Response.json(url.endsWith('/config') ? config : { id: 'report-1', project })),
  );

  return {
    url: new URL(`/admin/feedback/report-1${search}`, 'https://feedback.futo.tech'),
    params: { id: 'report-1' },
    parent: async () => ({}),
  } as unknown as Parameters<typeof load>[0];
};

describe('feedback detail load', () => {
  afterEach(() => {
    queryClient.clear();
    vi.unstubAllGlobals();
  });

  it('leads back to the list of the project with the filters it came with', async () => {
    const event = newEvent('immich', '?status=any&project=immich&query=upload&cursor=a');

    await expect(load(event)).resolves.toMatchObject({
      listHref: '/admin/projects/immich?status=any&query=upload&cursor=a',
    });
  });

  it('leads back to all feedback for a project that is no longer listed', async () => {
    await expect(load(newEvent('photos', '?query=upload'))).resolves.toMatchObject({
      listHref: '/admin/feedback?query=upload',
    });
  });
});
