import { createExecutionContext, createMessageBatch, getQueueResult, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { vi } from 'vitest';
import sut from '../index.js';
import { newClientIp } from './helpers.js';

export const QueueStub = { Intake: 'feedback-intake', DeadLetter: 'feedback-intake-dead-letter' };

type Delivery = { queue?: string; attempts?: number; bindings?: Record<string, unknown> };

export const submit = (
  body: BodyInit,
  { ip = newClientIp(), headers = {} }: { ip?: string; headers?: Record<string, string> } = {},
) => submitBody({ headers: { 'content-type': 'application/json', 'CF-Connecting-IP': ip, ...headers }, body });

export const submitJson = (body: unknown, options?: { ip?: string }) => submit(JSON.stringify(body), options);

export const submitBody = async (init: RequestInit) => {
  const { response, messages } = await submitHeldBody(init);
  if (messages.length > 0) {
    await deliver(messages);
  }

  return response;
};

export const submitHeldBody = async (
  { headers, body }: RequestInit,
  { bindings = {}, ctx = createExecutionContext() }: { bindings?: Partial<Env>; ctx?: ExecutionContext } = {},
) => {
  const messages: unknown[] = [];
  const send = (message: unknown) => {
    messages.push(message);
    return Promise.resolve();
  };
  const request = new Request('https://feedback.futo.tech/v1/submit', {
    method: 'POST',
    headers: { 'CF-Connecting-IP': newClientIp(), ...headers },
    body,
  });
  const intakeQueue = { send } as unknown as Queue;
  const response: Response = await sut.fetch(request, { ...env, INTAKE_QUEUE: intakeQueue, ...bindings }, ctx);
  await waitOnExecutionContext(ctx);
  return { response, messages };
};

export const deliver = async (
  bodies: unknown[],
  { queue = QueueStub.Intake, attempts = 1, bindings = {} }: Delivery = {},
) => {
  const batch = createMessageBatch(
    queue,
    bodies.map((body, index) => ({ id: `message-${index}`, timestamp: new Date(), attempts, body })),
  );
  const retries = batch.messages.map((message) => ({ msgId: message.id, retry: vi.spyOn(message, 'retry') }));
  const ctx = createExecutionContext();
  await sut.queue(batch, { ...env, ...bindings }, ctx);
  await waitOnExecutionContext(ctx);
  const { explicitAcks } = await getQueueResult(batch, ctx);
  const retried = retries.flatMap(({ msgId, retry }) =>
    retry.mock.calls.map(([options]) => ({ msgId, delaySeconds: options?.delaySeconds })),
  );
  return { acked: explicitAcks, retried };
};
