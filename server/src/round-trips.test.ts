import type { FeedbackResponseDto } from '@futo-org/feedback-sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newIsolate } from './test/isolate.js';
import { newMeteredDatabase } from './test/round-trips.js';
import { addComment, type Caller, resetFeedback, signInAdmin, storeReport } from './test/triage.js';

describe('D1 round trips', () => {
  let admin: Caller;
  let id: string;

  beforeEach(async () => {
    await resetFeedback();
    admin = await signInAdmin();
    id = await storeReport({});
    await addComment(admin, id, 'Looking into it.');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const send = async (init: RequestInit = {}) => {
    const { meter, DB } = newMeteredDatabase();
    const response = await newIsolate({ DB })(`/v1/feedback/${id}`, {
      ...init,
      headers: { ...admin, 'content-type': 'application/json' },
    });
    expect(response.status).toBe(200);
    return { meter, body: await response.json<FeedbackResponseDto>() };
  };

  it('two requests do not wait for each other', async () => {
    const { meter, DB } = newMeteredDatabase();
    const isolate = newIsolate({ DB });

    await Promise.all([isolate('/v1/auth/status', { headers: admin }), isolate('/v1/auth/status', { headers: admin })]);

    expect(meter).toMatchObject({ roundTrips: 2, atOnce: 2 });
  });

  it('a report is read together with its content', async () => {
    const { meter, body } = await send();

    expect(body.comments).toHaveLength(1);
    expect(meter).toMatchObject({ roundTrips: 4, atOnce: 3 });
  });

  it('a read mark returns the report it changed', async () => {
    const { meter, body } = await send({ method: 'PATCH', body: JSON.stringify({ isRead: true }) });

    expect(body).toMatchObject({ id, isRead: true });
    expect(meter.roundTrips).toBe(5);
  });
});
