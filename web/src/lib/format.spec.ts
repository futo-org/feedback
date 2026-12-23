import { DateTime } from 'luxon';
import { describe, expect, it } from 'vitest';
import { formatRelativeTime } from './format.js';

const now = DateTime.fromISO('2026-12-18T12:00:00.000Z');

describe('formatRelativeTime', () => {
  it.each([
    { iso: '2026-12-18T11:59:40.000Z', expected: 'now' },
    { iso: '2026-12-18T12:00:20.000Z', expected: 'now' },
    { iso: '2026-12-18T11:55:00.000Z', expected: '5 min. ago' },
    { iso: '2026-12-18T09:00:00.000Z', expected: '3 hr. ago' },
    { iso: '2026-12-17T12:00:00.000Z', expected: '1 day ago' },
    { iso: '2026-12-08T12:00:00.000Z', expected: '10 days ago' },
    { iso: '2026-10-18T12:00:00.000Z', expected: '2 mo. ago' },
    { iso: '2024-12-18T12:00:00.000Z', expected: '2 yr. ago' },
  ])('shows $iso as $expected', ({ iso, expected }) => {
    expect(formatRelativeTime(iso, now)).toBe(expected);
  });
});
