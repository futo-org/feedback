import { CloseReason, FeedbackStatus } from '@futo-org/feedback-sdk';
import { describe, expect, it } from 'vitest';
import { toFeedbackEditForm, toFeedbackUpdate } from './feedback-edit.js';

const open = { status: FeedbackStatus.Open, closeReason: null };
const closed = { status: FeedbackStatus.Closed, closeReason: CloseReason.Duplicate };

describe('toFeedbackEditForm', () => {
  it('starts from the saved report', () => {
    expect(toFeedbackEditForm(closed)).toEqual({ status: 'closed', closeReason: 'duplicate' });
  });

  it('offers resolved for an open report', () => {
    expect(toFeedbackEditForm(open)).toEqual({ status: 'open', closeReason: 'resolved' });
  });
});

describe('toFeedbackUpdate', () => {
  it.each([open, closed])('submits nothing for an unchanged $status report', (saved) => {
    expect(toFeedbackUpdate(saved, toFeedbackEditForm(saved))).toBeUndefined();
  });

  it.each([
    {
      title: 'closed',
      saved: open,
      change: { status: FeedbackStatus.Closed },
      expected: { status: 'closed', closeReason: 'resolved' },
    },
    {
      title: 'closed as spam',
      saved: open,
      change: { status: FeedbackStatus.Closed, closeReason: CloseReason.Spam },
      expected: { status: 'closed', closeReason: 'spam' },
    },
    {
      title: 'given another reason',
      saved: closed,
      change: { closeReason: CloseReason.NotPlanned },
      expected: { closeReason: 'not-planned' },
    },
    { title: 'reopened', saved: closed, change: { status: FeedbackStatus.Open }, expected: { status: 'open' } },
    {
      title: 'left open with a reason picked',
      saved: open,
      change: { closeReason: CloseReason.Spam },
      expected: undefined,
    },
  ])('submits only what changed when $title', ({ saved, change, expected }) => {
    expect(toFeedbackUpdate(saved, { ...toFeedbackEditForm(saved), ...change })).toEqual(expected);
  });
});
