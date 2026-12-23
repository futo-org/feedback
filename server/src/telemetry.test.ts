import { env } from 'cloudflare:workers';
import { DateTime } from 'luxon';
import { deliver, QueueStub } from './test/delivery.js';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { fakeFetch } from './test/fake-fetch.js';
import {
  eventsUrl,
  gaugesUrl,
  newGateway,
  newProdBindings,
  prodBindings,
  prodIdentity as identity,
  toAttributes,
  tracesUrl,
} from './test/gateway.js';
import { newSiteverify } from './test/helpers.js';
import { newMessage, withTrigger } from './test/intake.js';
import { dispatch, dispatchFailure, dispatchSubmit, dispatchScheduled } from './test/telemetry.js';

const bindings = newProdBindings();

const vmrange = String.raw`vmrange=\S+\.\.\.\S+`;

const getTimings = (response: Response) => {
  const entries = (response.headers.get('Server-Timing') ?? '').split(', ');
  return entries.map((entry) => /^(\w+);dur=\d+(?:\.\d{1,3})?$/.exec(entry)?.[1]);
};

describe('telemetry', () => {
  let logError: MockInstance<typeof console.error>;

  beforeEach(() => {
    logError = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends and logs no client address', async () => {
    const gateway = newGateway();
    fakeFetch(newSiteverify(), gateway);
    const logs = (['debug', 'info', 'log', 'warn'] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => {}),
    );
    const send = vi.fn().mockRejectedValueOnce(new Error('Too Many Requests'));
    const queue = { INTAKE_QUEUE: { send } };

    const failed = await dispatchSubmit({ ip: '192.0.2.77', bindings: { ...bindings, ...queue } });
    const accepted = await dispatchSubmit({ ip: '192.0.2.77', bindings: { ...bindings, ...queue } });
    await dispatchSubmit({ ip: '192.0.2.77', bindings: queue });

    expect([failed.status, accepted.status]).toEqual([503, 201]);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ clientIp: '192.0.2.77' }));
    expect(gateway.getTraces()).toHaveLength(2);
    const logged = [logError, ...logs].flatMap(({ mock }) => mock.calls.flat().map(String));
    const answers = await Promise.all([failed.text(), accepted.text()]);
    const output = [...gateway.calls.map(({ body }) => body), ...logged, ...answers].join('\n');
    expect(output).toContain('/v1/submit');
    expect(output).not.toContain('192.0.2.77');
  });

  describe('Server-Timing', () => {
    it('lists the request and each repository call on a success', async () => {
      fakeFetch(newSiteverify());

      const response = await dispatchSubmit();

      expect(response.status).toBe(201);
      expect(getTimings(response)).toEqual(['request', 'rate_limit_limit', 'turnstile_verify', 'queue_send']);
    });

    it('lists the request on a 4xx', async () => {
      const response = await dispatch('/v1/missing');

      expect(response.status).toBe(404);
      expect(getTimings(response)).toEqual(['request']);
    });

    it('lists the failed call on a 500', async () => {
      const response = await dispatchFailure();

      expect(response.status).toBe(500);
      expect(getTimings(response)).toEqual(['request', 'api_key_get_by_key_hash']);
    });

    it('keeps the calls of concurrent requests apart', async () => {
      fakeFetch(newSiteverify());

      const [submit, health] = await Promise.all([dispatchSubmit(), dispatch('/health')]);

      expect(getTimings(submit)).toHaveLength(4);
      expect(getTimings(health)).toEqual(['request']);
    });
  });

  describe('events', () => {
    it('counts the response and puts each duration in a bucket', async () => {
      const gateway = newGateway();
      fakeFetch(newSiteverify(), gateway);

      await dispatchSubmit({ bindings });

      expect(gateway.getLines(eventsUrl)).toEqual([
        `feedback,feedback_project=immich,${identity} submit=1`,
        `feedback_http,method=POST,path=/v1/submit,status=201,${identity} response=1`,
        expect.stringMatching(
          `^feedback_http_request_duration,method=POST,path=/v1/submit,${vmrange},${identity} bucket=1$`,
        ),
        ...['rate_limit_limit', 'turnstile_verify', 'queue_send'].map((operation) =>
          expect.stringMatching(`^feedback_operation_duration,operation=${operation},${vmrange},${identity} bucket=1$`),
        ),
      ]);
    });

    it.each([
      ['GET', '/health', 'method=GET,path=/health,status=200'],
      ['GET', '/v1/feedback/0195?x=1', 'method=GET,path=/v1/feedback/:id,status=401'],
      ['GET', '/v1/wp-login.php', 'method=GET,path=other,status=404'],
      ['PURGE', '/health', 'method=other,path=other,status=404'],
    ])('labels %s %s by its route', async (method, path, tags) => {
      const gateway = newGateway();
      fakeFetch(gateway);

      await dispatch(path, { init: { method }, bindings });

      expect(gateway.getLines(eventsUrl)).toContain(`feedback_http,${tags},${identity} response=1`);
    });

    it('counts a 500', async () => {
      const gateway = newGateway();
      fakeFetch(gateway);

      await dispatchFailure(bindings);

      expect(gateway.getLines(eventsUrl)).toContain(
        `feedback_http,method=GET,path=/v1/feedback,status=500,${identity} response=1`,
      );
    });

    it('counts an accepted submit where the flood alert looks', async () => {
      const { TEST_INTAKE_ALERTS: alerts } = env as unknown as { TEST_INTAKE_ALERTS: string };
      const [, series, labels] = /uid: feedback-submit-flood\n[^]*?\((\w+):1m_sum_samples\{(.+)\}/.exec(alerts)!;
      const gateway = newGateway();
      fakeFetch(newSiteverify(), gateway);

      await dispatchSubmit({ bindings });

      const line = gateway.getLines(eventsUrl).find((line) => line.startsWith('feedback_http,'))!;
      expect(series).toBe('feedback_http_response');
      expect(line.split(/[, ]/)).toEqual(expect.arrayContaining(labels.replaceAll('"', '').split(', ')));
    });

    it('files a project that is not registered under other', async () => {
      const gateway = newGateway();
      fakeFetch(gateway);

      await dispatchSubmit({ body: { project: 'made-up' }, bindings });

      expect(gateway.getLines(eventsUrl)).toContain(`feedback,feedback_project=other,${identity} submit=1`);
    });

    it('takes the identity from the bindings', async () => {
      const gateway = newGateway();
      fakeFetch(gateway);

      await dispatch('/health', {
        bindings: { ...bindings, O11Y_PROJECT: 'p', O11Y_CLUSTER: 'c', O11Y_PROVIDER: 'v', O11Y_REGION: 'r' },
      });

      expect(gateway.getLines(eventsUrl)).toContain(
        'feedback_http,method=GET,path=/health,status=200,project=p,env=prod,cluster=c,provider=v,region=r response=1',
      );
    });

    it.each([
      ['the url', { O11Y_GATEWAY_URL: undefined }],
      ['the token', { O11Y_TOKEN: undefined }],
      ['a blank token', { O11Y_TOKEN: ' ' }],
      ['the environment', { ENVIRONMENT: undefined }],
    ])('fetches nothing without %s', async (_, missing) => {
      const fetchSpy = fakeFetch();

      await dispatch('/health', { bindings: { ...bindings, ...missing } });

      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('logs what it would send once in local development', async () => {
      const logDebug = vi.spyOn(console, 'debug').mockImplementation(() => {});

      await dispatch('/health');

      expect(logDebug).toHaveBeenCalledOnce();
      expect(logDebug).toHaveBeenCalledWith(expect.stringContaining('feedback_http,method=GET,path=/health'));
    });

    it('answers when the gateway is down', async () => {
      fakeFetch(newGateway({ status: 503 }));

      const response = await dispatch('/health', { bindings });

      expect(response.status).toBe(200);
      expect(logError).toHaveBeenCalledWith('o11y: /serverless/insert/influx/write answered 503', 'unavailable');
    });

    it('logs a gateway that cannot be reached', async () => {
      fakeFetch({ handle: () => Promise.reject(new Error('connection refused')) });

      const response = await dispatch('/health', { bindings });

      expect(response.status).toBe(200);
      expect(logError).toHaveBeenCalledWith(
        'o11y: /serverless/insert/influx/write failed',
        new Error('connection refused'),
      );
    });

    it.each([
      ['gateway address', { O11Y_GATEWAY_URL: 'not a url' }],
      ['trace sample rate', { O11Y_TRACE_SAMPLE_RATE: 'abc' }],
    ])('answers and logs an error when the %s is invalid', async (_, invalid) => {
      const response = await dispatch('/health', { bindings: { ...bindings, ...invalid } });

      expect(response.status).toBe(200);
      expect(getTimings(response)).toEqual(['request']);
      expect(logError).toHaveBeenCalledWith(expect.objectContaining({ name: 'ZodError' }));
    });
  });

  describe('queue', () => {
    const deliverCounted = async (bodies: unknown[], queue?: string) => {
      const gateway = newGateway();
      fakeFetch(gateway);
      await deliver(bodies, { queue, bindings });
      return gateway.getLines(eventsUrl);
    };

    const toMessageLine = (queue: string, outcome: string) =>
      `feedback_intake,queue=${queue},outcome=${outcome},${identity} message=1`;

    it('counts each message of a batch and times one insert', async () => {
      const lines = await deliverCounted([newMessage(), { version: 2 }, newMessage()]);

      const delayLine = expect.stringMatching(
        `^feedback_intake_delay,queue=intake,${vmrange},${identity} bucket=1$`,
      ) as string;
      expect(lines).toEqual([
        delayLine,
        delayLine,
        toMessageLine('intake', 'stored'),
        toMessageLine('intake', 'retried'),
        toMessageLine('intake', 'stored'),
        expect.stringContaining('feedback_operation_duration,operation=feedback_create,'),
      ]);
    });

    it.each([
      { lane: 'intake', queue: QueueStub.Intake, minutes: 10, range: '5.995e+05...6.813e+05' },
      { lane: 'dead_letter', queue: QueueStub.DeadLetter, minutes: 60, range: '3.594e+06...4.084e+06' },
      { lane: 'intake', queue: QueueStub.Intake, minutes: -1, range: '0...1.000e-09' },
    ])(
      'times a report the $lane lane stores $minutes minutes after its submit',
      async ({ lane, queue, minutes, range }) => {
        const createdAt = DateTime.utc().minus({ minutes }).toISO();

        const lines = await deliverCounted([{ ...newMessage(), createdAt }], queue);

        expect(lines).toContain(`feedback_intake_delay,queue=${lane},vmrange=${range},${identity} bucket=1`);
      },
    );

    it('does not time a report the database refuses', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});

      const lines = await withTrigger('BEFORE INSERT ON feedback', () => deliverCounted([newMessage()]));

      expect(lines.filter((line) => line.startsWith('feedback_intake_delay'))).toEqual([]);
    });

    it('times a report where the delay alert looks', async () => {
      const { TEST_INTAKE_ALERTS: alerts } = env as unknown as { TEST_INTAKE_ALERTS: string };
      const [, series, labels] = /uid: feedback-intake-slow\n[^]*?\((\w+):1m_sum_samples\{(.+)\}/.exec(alerts)!;

      const lines = await deliverCounted([newMessage()]);

      const line = lines.find((line) => line.startsWith('feedback_intake_delay,'))!;
      expect(series).toBe('feedback_intake_delay_bucket');
      expect(line.split(/[, ]/)).toEqual(expect.arrayContaining(labels.replaceAll('"', '').split(', ')));
    });

    it('counts a message the database refuses as retried', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});

      const lines = await withTrigger('BEFORE INSERT ON feedback', () => deliverCounted([newMessage()]));

      expect(lines).toContain(toMessageLine('intake', 'retried'));
    });

    it('counts what the dead-letter lane does', async () => {
      const lines = await deliverCounted([newMessage(), { version: 2 }], QueueStub.DeadLetter);

      expect(lines).toContain(toMessageLine('dead_letter', 'stored'));
      expect(lines).toContain(toMessageLine('dead_letter', 'unreadable'));
    });

    it('counts a dead letter it could not store as retried', async () => {
      const lines = await withTrigger('BEFORE INSERT ON feedback', () =>
        deliverCounted([newMessage()], QueueStub.DeadLetter),
      );

      expect(lines).toContain(toMessageLine('dead_letter', 'retried'));
    });

    it('acknowledges messages when the gateway is down', async () => {
      fakeFetch(newGateway({ status: 503 }));

      const { acked } = await deliver([newMessage()], { bindings });

      expect(acked).toEqual(['message-0']);
    });
  });

  describe('traces', () => {
    const dispatchTraced = async (traceparent?: string) => {
      const gateway = newGateway();
      fakeFetch(gateway);

      await dispatch('/health', { init: { headers: traceparent ? { traceparent } : {} }, bindings });

      const [{ spans }] = gateway.getTraces();
      return spans[0];
    };

    it('exports the request and a child for each repository call', async () => {
      const gateway = newGateway();
      fakeFetch(newSiteverify(), gateway);

      await dispatchSubmit({ bindings });

      const [{ resource, spans }] = gateway.getTraces();
      const [root, ...children] = spans;
      expect(resource).toEqual({
        'service.name': 'feedback',
        project: 'feedback',
        env: 'prod',
        cluster: 'feedback',
        provider: 'cloudflare',
        region: 'world',
      });
      expect(root).toEqual({
        traceId: expect.stringMatching(/^[\da-f]{32}$/),
        spanId: expect.stringMatching(/^[\da-f]{16}$/),
        name: 'POST /v1/submit',
        kind: 2,
        startTimeUnixNano: expect.stringMatching(/^\d{19}$/),
        endTimeUnixNano: expect.stringMatching(/^\d{19}$/),
        attributes: expect.any(Array),
        status: { code: 0 },
      });
      expect(toAttributes(root.attributes)).toEqual({
        'http.request.method': 'POST',
        'http.route': '/v1/submit',
        'http.response.status_code': 201,
      });
      expect(children.map(({ name, kind }) => [name, kind])).toEqual([
        ['rate_limit_limit', 3],
        ['turnstile_verify', 3],
        ['queue_send', 3],
      ]);
      expect(new Set(children.map(({ traceId, parentSpanId }) => `${traceId} ${parentSpanId}`))).toEqual(
        new Set([`${root.traceId} ${root.spanId}`]),
      );
      expect(new Set(spans.map(({ spanId }) => spanId)).size).toBe(4);
    });

    it('continues a valid traceparent', async () => {
      const root = await dispatchTraced('00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01');

      expect(root.traceId).toBe('0af7651916cd43dd8448eb211c80319c');
      expect(root.parentSpanId).toBe('b7ad6b7169203331');
    });

    it.each([
      ['an all-zero trace id', '00-00000000000000000000000000000000-b7ad6b7169203331-01'],
      ['an all-zero parent id', '00-0af7651916cd43dd8448eb211c80319c-0000000000000000-01'],
      ['upper case', '00-0AF7651916CD43DD8448EB211C80319C-B7AD6B7169203331-01'],
      ['a short id', '00-0af7651916cd43dd-b7ad6b7169203331-01'],
      ['extra parts', '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01-x'],
    ])('ignores a traceparent with %s', async (_, traceparent) => {
      const root = await dispatchTraced(traceparent);

      expect(root.traceId).toMatch(/^[\da-f]{32}$/);
      expect(root.traceId).not.toBe(traceparent.split('-', 2)[1]);
      expect(root.parentSpanId).toBeUndefined();
    });

    it('exports no trace at sample rate 0', async () => {
      const gateway = newGateway();
      fakeFetch(gateway);

      await dispatch('/health', { bindings: { ...bindings, O11Y_TRACE_SAMPLE_RATE: '0' } });

      expect(gateway.calls.map(({ url }) => url)).toEqual([eventsUrl]);
    });

    it.each([
      ['GET', '/v1/wp-login.php'],
      ['PURGE', '/health'],
    ])('exports no trace for %s %s without a route', async (method, path) => {
      const gateway = newGateway();
      fakeFetch(gateway);

      await dispatch(path, { init: { method }, bindings });

      expect(gateway.getLines(eventsUrl)).not.toEqual([]);
      expect(gateway.getTraces()).toEqual([]);
    });

    it('exports a 5xx at sample rate 0', async () => {
      const gateway = newGateway();
      fakeFetch(gateway);

      await dispatchFailure({ ...bindings, O11Y_TRACE_SAMPLE_RATE: '0' });

      const [{ spans }] = gateway.getTraces();
      expect(gateway.calls.map(({ url }) => url).toSorted()).toEqual([eventsUrl, tracesUrl]);
      expect(spans.map(({ name, status }) => [name, status.code])).toEqual([
        ['GET /v1/feedback', 2],
        ['api_key_get_by_key_hash', 2],
      ]);
    });
  });

  describe('heartbeat', () => {
    it('writes to the gauge path on a schedule', async () => {
      const gateway = newGateway();
      fakeFetch(gateway);

      await dispatchScheduled({ bindings });

      expect(gateway.getLines(gaugesUrl)).toContain(`feedback,${identity} heartbeat=1`);
    });

    it('sends nothing without a gateway', async () => {
      const gateway = newGateway();
      fakeFetch(gateway);

      await dispatchScheduled({ bindings: prodBindings });

      expect(gateway.calls).toEqual([]);
    });
  });
});
