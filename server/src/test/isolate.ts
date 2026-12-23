import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import worker from '../index.js';

export const newIsolate = (bindings: Record<string, unknown> = {}) => {
  const isolateEnv = { ...env, ...bindings };
  return async (path: string, init?: RequestInit) => {
    const ctx = createExecutionContext();
    const response = await worker.fetch(new Request(`https://feedback.futo.tech${path}`, init), isolateEnv, ctx);
    await waitOnExecutionContext(ctx);
    return response;
  };
};
