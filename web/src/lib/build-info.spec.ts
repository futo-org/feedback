import { formatDateTime } from '#lib/format.js';
import { describe, expect, it } from 'vitest';
import { buildInfo, toBuildRows } from './build-info.js';

const commit = '6ae53d84c5b7e0f1a2b3c4d5e6f708192a3b4c5d';

describe('buildInfo', () => {
  it('comes from the build', () => {
    expect(buildInfo).toEqual({
      version: expect.stringMatching(/^\d+\.\d+\.\d+$/),
      commit: expect.stringMatching(/^[\da-f]{40}$/),
      builtAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.+Z$/),
    });
  });
});

describe('toBuildRows', () => {
  it('links the short commit', () => {
    expect(toBuildRows({ version: '1.2.3', commit, builtAt: '2026-12-22T10:00:00.000Z' })).toEqual([
      { label: 'Version', value: '1.2.3' },
      { label: 'Commit', value: '6ae53d8', href: `https://github.com/futo-org/feedback/commit/${commit}` },
      { label: 'Built', value: formatDateTime('2026-12-22T10:00:00.000Z') },
    ]);
  });

  it('has no link without a commit', () => {
    const rows = toBuildRows({ version: '1.2.3', commit: null, builtAt: '2026-12-22T10:00:00.000Z' });

    expect(rows[1]).toEqual({ label: 'Commit', value: null, href: null });
  });
});
