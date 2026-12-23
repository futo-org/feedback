import { Constants } from '#lib/constants.js';
import { CloseReason, FeedbackStatus } from '@futo-org/feedback-sdk';
import { describe, expect, it } from 'vitest';
import { getStatusLabel, getStatusVisual, toOpenCountLabel, toShortList } from './labels.js';

const { Open, Closed } = FeedbackStatus;

describe('toOpenCountLabel', () => {
  it.each([
    { openCount: 0, hasMoreOpen: false, expected: 'No open reports' },
    { openCount: 1, hasMoreOpen: false, expected: '1 open' },
    { openCount: 1000, hasMoreOpen: false, expected: '1000 open' },
    { openCount: 1000, hasMoreOpen: true, expected: '1000+ open' },
  ])('says $expected', ({ expected, ...counts }) => {
    expect(toOpenCountLabel(counts)).toBe(expected);
  });
});

describe('toShortList', () => {
  it.each([
    { items: [], expected: '' },
    { items: ['Read reports'], expected: 'Read reports' },
    { items: ['Read reports', 'Update status'], expected: 'Read reports +1' },
    { items: ['Read reports', 'Update status', 'Add comments'], expected: 'Read reports +2' },
  ])('says $expected', ({ items, expected }) => {
    expect(toShortList(items)).toBe(expected);
  });
});

describe('getStatusLabel', () => {
  it.each([
    { status: Open, closeReason: null, expected: 'Open', reasonOnly: 'Open' },
    { status: Closed, closeReason: CloseReason.Resolved, expected: 'Closed · Resolved', reasonOnly: 'Resolved' },
    {
      status: Closed,
      closeReason: CloseReason.NotPlanned,
      expected: 'Closed · Not planned',
      reasonOnly: 'Not planned',
    },
    { status: Closed, closeReason: CloseReason.Duplicate, expected: 'Closed · Duplicate', reasonOnly: 'Duplicate' },
    { status: Closed, closeReason: CloseReason.Spam, expected: 'Closed · Spam', reasonOnly: 'Spam' },
  ])('is $expected, or $reasonOnly without the status', ({ expected, reasonOnly, ...feedback }) => {
    expect(getStatusLabel(feedback)).toBe(expected);
    expect(getStatusLabel(feedback, { showStatus: false })).toBe(reasonOnly);
  });
});

describe('getStatusVisual', () => {
  it('has its own icon for open and for every reason', () => {
    const reasons = Object.values(CloseReason).map((closeReason) => getStatusVisual({ closeReason }).icon);

    expect(new Set([getStatusVisual({ closeReason: null }).icon, ...reasons]).size).toBe(5);
  });

  it.each([
    { closeReason: null, expected: 'success' },
    { closeReason: CloseReason.Spam, expected: 'danger' },
  ])('is $expected for the reason $closeReason', ({ closeReason, expected }) => {
    expect(getStatusVisual({ closeReason }).color).toBe(expected);
  });
});

describe('CategoryVisuals', () => {
  it('has its own icon for every category', () => {
    const visuals = Object.values(Constants.CategoryVisuals);

    expect(new Set(visuals.map(({ icon }) => icon)).size).toBe(7);
  });
});
