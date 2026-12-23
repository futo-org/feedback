import { Constants } from '@futo-org/feedback-sdk';
import { queryClient } from '#lib/queries/client.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { load as loadReport } from '../../routes/admin/feedback/[id]/+page.js';
import { load as loadReports } from '../../routes/admin/feedback/+page.js';
import { load as loadProject } from '../../routes/admin/projects/[project]/+page.js';

describe('admin pages', () => {
  afterEach(() => {
    queryClient.clear();
    vi.unstubAllGlobals();
  });

  it.each([
    { title: 'a report', load: loadReport },
    { title: 'all reports', load: loadReports },
    { title: 'the reports of a project', load: loadProject },
  ])('$title asks for the config while access is checked', ({ load }) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    );

    void (load as (event: object) => Promise<unknown>)({
      url: new URL('https://feedback.futo.tech/admin'),
      params: { id: 'report-1', project: 'immich' },
      parent: () => new Promise(() => {}),
    });

    expect(fetch).toHaveBeenCalledExactlyOnceWith(Constants.Api.ConfigPath, expect.anything());
  });
});
