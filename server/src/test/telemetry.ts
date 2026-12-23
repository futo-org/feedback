import { createExecutionContext, createScheduledController, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import worker from '../index.js';
import { newClientIp, newSubmit } from './helpers.js';
import { newIsolate } from './isolate.js';

type Bindings = Record<string, unknown>;

type DispatchOptions = { init?: RequestInit; bindings?: Bindings };

export const dispatch = (path: string, { init, bindings }: DispatchOptions = {}) => newIsolate(bindings)(path, init);

type SubmitOptions = { body?: Record<string, unknown>; ip?: string; bindings?: Bindings };

export const dispatchSubmit = ({ body, ip = newClientIp(), bindings }: SubmitOptions = {}) =>
  dispatch('/v1/submit', {
    init: {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'CF-Connecting-IP': ip },
      body: JSON.stringify(newSubmit(body)),
    },
    bindings,
  });

export const dispatchFailure = (bindings?: Bindings) =>
  dispatch('/v1/feedback', {
    init: { headers: { authorization: 'Bearer fbk_any' } },
    bindings: { ...bindings, DB: undefined },
  });

export const dispatchScheduled = async ({
  scheduledTime,
  bindings,
}: { scheduledTime?: Date; bindings?: Bindings } = {}) => {
  const ctx = createExecutionContext();
  try {
    await worker.scheduled(createScheduledController({ scheduledTime }), { ...env, ...bindings }, ctx);
  } finally {
    await waitOnExecutionContext(ctx);
  }
};
