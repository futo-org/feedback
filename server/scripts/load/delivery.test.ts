import { describe, expect, it } from 'vitest';
import { getDeliveryProblems } from './delivery.ts';

const delivered = {
  submitted: { accepted: 10, acceptedFiles: 4 },
  stored: { reports: 10, distinctReports: 10, attachments: 4 },
  deadLetters: 0,
  drainMs: 900,
};

describe(getDeliveryProblems.name, () => {
  it('should accept a run that stored everything', () => {
    expect(getDeliveryProblems(delivered)).toEqual([]);
  });

  it.each([
    {
      name: 'a lost report',
      change: { stored: { reports: 9, distinctReports: 9, attachments: 4 } },
      problem: 'Stored 9 of 10 accepted reports',
    },
    {
      name: 'a report stored in place of another',
      change: { stored: { reports: 10, distinctReports: 9, attachments: 4 } },
      problem: 'Stored 1 reports twice',
    },
    {
      name: 'a lost file',
      change: { stored: { reports: 10, distinctReports: 10, attachments: 3 } },
      problem: 'Stored 3 of 4 accepted files',
    },
    { name: 'a dead letter', change: { deadLetters: 1 }, problem: 'Found 1 dead letters' },
    { name: 'a slow drain', change: { drainMs: null }, problem: 'The queue did not drain within 25 seconds' },
    {
      name: 'a run without reports',
      change: {
        submitted: { accepted: 0, acceptedFiles: 0 },
        stored: { reports: 0, distinctReports: 0, attachments: 0 },
      },
      problem: 'No report was accepted',
    },
  ])('should report $name', ({ change, problem }) => {
    expect(getDeliveryProblems({ ...delivered, ...change })).toEqual([problem]);
  });
});
