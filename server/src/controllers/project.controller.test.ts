import { Permission, type ProjectSummaryResponseDto } from '@futo-org/feedback-sdk';
import { beforeEach, describe, expect, it } from 'vitest';
import { expectValidationError } from '../test/helpers.js';
import {
  anonymous,
  type Caller,
  deleteFeedback,
  newApiKey,
  resetFeedback,
  searchProjects,
  signInAdmin,
  statusOf,
  storeReport,
  storeReports,
  updateFeedback,
  withKey,
} from '../test/triage.js';

const readProjects = async (caller: Caller, params: Record<string, string> = {}) => {
  const response = await searchProjects(caller, params);
  expect(response.status).toBe(200);
  return response.json<ProjectSummaryResponseDto[]>();
};

const immich = { id: 'immich', name: 'Immich', openCount: 0, hasMoreOpen: false };
const notes = { id: 'futo-notes', name: 'FUTO Notes', openCount: 0, hasMoreOpen: false };

describe('GET /v1/projects', () => {
  let admin: Caller;

  beforeEach(async () => {
    await resetFeedback();
    admin = await signInAdmin();
  });

  it('lists every project in registry order, also without reports', async () => {
    expect(await readProjects(admin)).toEqual([immich, notes]);
  });

  it('counts the open reports of each project', async () => {
    await storeReports(3, { project: 'immich' });
    await storeReport({ project: 'futo-notes' });

    expect(await readProjects(admin)).toEqual([
      { ...immich, openCount: 3 },
      { ...notes, openCount: 1 },
    ]);
  });

  it('leaves out closed reports until they are reopened', async () => {
    const [id] = await storeReports(2, { project: 'immich' });

    await updateFeedback(admin, id, { status: 'closed', closeReason: 'resolved' });
    expect(await readProjects(admin, { id: 'immich' })).toEqual([{ ...immich, openCount: 1 }]);

    await updateFeedback(admin, id, { status: 'open' });
    expect(await readProjects(admin, { id: 'immich' })).toEqual([{ ...immich, openCount: 2 }]);
  });

  it('leaves out deleted reports', async () => {
    const [id] = await storeReports(2, { project: 'immich' });

    await deleteFeedback(admin, id);

    expect(await readProjects(admin, { id: 'immich' })).toEqual([{ ...immich, openCount: 1 }]);
  });

  it('counts up to 1000 and says when there are more', async () => {
    await storeReports(1000, { project: 'immich' });
    expect(await readProjects(admin, { id: 'immich' })).toEqual([{ ...immich, openCount: 1000, hasMoreOpen: false }]);

    await storeReport({ project: 'immich' });
    expect(await readProjects(admin, { id: 'immich' })).toEqual([{ ...immich, openCount: 1000, hasMoreOpen: true }]);
  });

  it('lists only the project with the id', async () => {
    await storeReport({ project: 'immich' });

    expect(await readProjects(admin, { id: 'futo-notes' })).toEqual([notes]);
  });

  it('lists nothing for an unknown id', async () => {
    expect(await readProjects(admin, { id: 'unknown' })).toEqual([]);
  });

  it('refuses an empty id', async () => {
    await expectValidationError(await searchProjects(admin, { id: '' }), 'id');
  });

  it('answers an API key with feedback.read', async () => {
    const { secret } = await newApiKey(admin, [Permission.FeedbackRead]);

    expect(await readProjects(withKey(secret))).toEqual([immich, notes]);
  });

  it('refuses an API key without feedback.read', async () => {
    const { secret } = await newApiKey(admin, [Permission.ContactRead]);

    const response = searchProjects(withKey(secret));

    expect(await statusOf(response)).toBe(403);
  });

  it('refuses a caller without a session or key', async () => {
    expect(await statusOf(searchProjects(anonymous))).toBe(401);
  });
});
