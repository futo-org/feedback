import { FeedbackHttpError, FeedbackNetworkError } from '@futo-org/feedback-sdk';
import { describe, expect, it } from 'vitest';
import { getFieldErrors } from './errors.js';

const validation = (errors: { path: string; message: string }[]) =>
  new FeedbackHttpError(400, { message: 'Validation failed', errors });

describe('getFieldErrors', () => {
  it('puts each message on its field', () => {
    const error = validation([
      { path: 'closeReason', message: 'Expected status to be closed' },
      { path: 'status', message: 'Invalid option' },
    ]);

    expect(getFieldErrors(error)).toEqual({ closeReason: 'Expected status to be closed', status: 'Invalid option' });
  });

  it('puts an item message on its list', () => {
    expect(getFieldErrors(validation([{ path: 'permissions.0', message: 'Invalid option' }]))).toEqual({
      permissions: 'Invalid option',
    });
  });

  it('keeps the first message per field', () => {
    const error = validation([
      { path: 'name', message: 'Too short' },
      { path: 'name', message: 'Too plain' },
    ]);

    expect(getFieldErrors(error)).toEqual({ name: 'Too short' });
  });

  it.each([
    { title: 'a forbidden reply', error: new FeedbackHttpError(403, { message: 'Forbidden' }) },
    { title: 'an unreadable reply', error: new FeedbackHttpError(500, null) },
    { title: 'a network failure', error: new FeedbackNetworkError(new TypeError('Failed to fetch')) },
    { title: 'any other error', error: new Error('boom') },
  ])('has no field errors for $title', ({ error }) => {
    expect(getFieldErrors(error)).toEqual({});
  });
});
