import { describe, expect, it } from 'vitest';
import { load } from './+page.js';

const signIn = { label: 'Try again', href: '/v1/auth/login' };
const chooseAccount = { label: 'Sign in with another account', href: '/v1/auth/login?prompt=select_account' };

const open = (search: string) =>
  load({ url: new URL(`/sign-in-failed${search}`, 'https://feedback.futo.tech') } as Parameters<typeof load>[0]);

describe('sign-in failure page load', () => {
  it.each([
    { reason: 'no-access', heading: 'No access', message: /ask for the feedback-admin role/i, action: chooseAccount },
    { reason: 'expired', heading: 'Sign-in expired', message: /took too long/, action: signIn },
    { reason: 'failed', heading: 'Sign-in failed', message: /went wrong/, action: signIn },
    { reason: 'unavailable', heading: 'Sign-in unavailable', message: /cannot be reached/, action: signIn },
    { reason: 'rate-limited', heading: 'Too many sign-ins', message: /wait a minute/i, action: signIn },
  ])('explains $reason and offers one way on', ({ reason, heading, message, action }) => {
    const { failure } = open(`?reason=${reason}`);

    expect(failure).toEqual({ heading, message: expect.stringMatching(message), action });
  });

  it.each(['', '?reason=', '?reason=%3Cb%3Eevil%3C%2Fb%3E', '?reason=toString'])(
    'shows a plain failure for %j',
    (search) => {
      expect(open(search).failure.heading).toBe('Sign-in failed');
    },
  );
});
