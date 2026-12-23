import { DateTime } from 'luxon';

export const formatRelativeTime = (iso: string, now: DateTime = DateTime.now()) => {
  const date = DateTime.fromISO(iso);
  if (Math.abs(date.diff(now).as('minutes')) < 1) {
    return 'now';
  }

  return date.toRelative({ base: now, locale: 'en', style: 'short', rounding: 'round' });
};

export const formatDateTime = (iso: string) =>
  DateTime.fromISO(iso).toLocaleString({ dateStyle: 'medium', timeStyle: 'short' });
