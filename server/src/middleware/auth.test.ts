import { Permission } from '@futo-org/feedback-sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { request } from '../test/helpers.js';
import {
  type Caller,
  createApiKey,
  deleteApiKey,
  deleteFeedback,
  getFeedback,
  newApiKey,
  searchApiKeys,
  signInAdmin,
  statusOf,
  submitFeedback,
  updateApiKey,
  updateFeedback,
  withKey,
} from '../test/triage.js';

const siblingOrigin = 'https://notes.futo.tech';

const otherOrigins: [string, string][] = [
  ['another site', 'https://evil.test'],
  ['a sibling host', siblingOrigin],
  ['a preview host', 'https://feedback.pr-5.dev.futo.tech'],
  ['a local app', 'http://localhost:5180'],
  ['another port', 'https://feedback.futo.tech:8443'],
  ['an opaque origin', 'null'],
];

const readApiKeys = async (caller: Caller) => {
  const response = await searchApiKeys(caller);
  return response.json();
};

const logout = (caller: Caller) => request('/v1/auth/logout', { method: 'POST', headers: caller });

describe('writes with a session cookie', () => {
  let admin: Caller;
  let sibling: Caller;

  beforeEach(async () => {
    admin = await signInAdmin();
    sibling = { ...admin, origin: siblingOrigin };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each<[string, string?]>([...otherOrigins, ['no origin']])('are refused from %s', async (_, origin) => {
    const response = await logout({ cookie: admin.cookie, ...(origin && { origin }) });

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ message: 'Forbidden' });
    expect(await statusOf(searchApiKeys(admin))).toBe(200);
  });

  it('cannot change API keys from a sibling host', async () => {
    const { id } = await newApiKey(admin, [Permission.FeedbackRead], 'Kept');
    const before = await readApiKeys(admin);

    const statuses = [
      await statusOf(createApiKey(sibling, { name: 'Bot', permissions: [Permission.FeedbackRead] })),
      await statusOf(updateApiKey(sibling, id, { name: 'Renamed' })),
      await statusOf(deleteApiKey(sibling, id)),
    ];

    expect(statuses).toEqual([403, 403, 403]);
    expect(await readApiKeys(admin)).toEqual(before);
  });

  it('cannot change reports from a sibling host', async () => {
    const id = await submitFeedback();

    const statuses = [
      await statusOf(updateFeedback(sibling, id, { status: 'closed', closeReason: 'spam' })),
      await statusOf(deleteFeedback(sibling, id)),
    ];

    expect(statuses).toEqual([403, 403]);
    const feedback = await getFeedback(admin, id);
    expect(await feedback.json()).toMatchObject({ status: 'open' });
  });

  it('are accepted from the app', async () => {
    const id = await submitFeedback();

    expect(await statusOf(updateFeedback(admin, id, { status: 'closed', closeReason: 'spam' }))).toBe(200);
    expect(await statusOf(deleteFeedback(admin, id))).toBe(204);
    expect(await statusOf(logout(admin))).toBe(200);
  });

  it('do not limit reads or API keys to one origin', async () => {
    const id = await submitFeedback();
    const { secret } = await newApiKey(admin, [Permission.FeedbackRead, Permission.FeedbackUpdate]);

    expect(await statusOf(getFeedback(sibling, id))).toBe(200);
    const keyCaller = { ...sibling, ...withKey(secret) };
    expect(await statusOf(updateFeedback(keyCaller, id, { status: 'closed', closeReason: 'spam' }))).toBe(200);
  });
});
