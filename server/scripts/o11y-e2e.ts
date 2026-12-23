import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { parseEnv } from 'node:util';

const envFile = '.dev.vars.example';
const services = ['vmauth', 'victoria-metrics', 'vmagent-serverless', 'victoria-traces'];
const workerUrl = `http://localhost:${process.env.E2E_PORT ?? 8792}`;
const pollMs = 1000;
const timeoutMs = 180_000;
const { O11Y_GATEWAY_URL: gatewayUrl, O11Y_TOKEN: token } = parseEnv(readFileSync(envFile, 'utf8'));
const statePath = mkdtempSync(path.join(tmpdir(), 'feedback-o11y-'));
const startedAt = Date.now();
const identity = 'project="feedback",env="dev",cluster="feedback",provider="cloudflare",region="world"';

const compose = (...args: string[]) =>
  execFileSync('docker', ['compose', '-f', '../compose.yaml', '--profile', 'o11y', ...args], { stdio: 'inherit' });

const tryOnce = async <T>(attempt: () => Promise<T | null>) => {
  try {
    return await attempt();
  } catch {
    return null;
  }
};

const poll = async <T>(name: string, attempt: () => Promise<T | null>): Promise<T> => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const result = await tryOnce(attempt);
    if (result !== null) {
      console.log(`ok ${name}`);
      return result;
    }
    await wait(pollMs);
  }
  throw new Error(`Timed out waiting for ${name}`);
};

const gateway = (pathname: string, init: RequestInit = {}) =>
  fetch(new URL(pathname, gatewayUrl), { ...init, headers: { authorization: `Bearer ${token}` } });

const isOk = async (pending: Promise<Response>) => {
  const { ok } = await pending;
  return ok ? true : null;
};

const query = async (expression: string) => {
  type Series = { metric: Record<string, string>; value: [number, string] };
  const parameters = new URLSearchParams({ query: expression, latency_offset: '1s' });
  const response = await gateway(`/select/0/prometheus/api/v1/query?${parameters}`);
  const { data } = (await response.json()) as { data: { result: Series[] } };
  return data.result.length === 0 ? null : data.result;
};

const pollQuery = async (name: string, toExpression: (window: string) => string) => {
  const series = await poll(name, () => {
    const elapsedSeconds = Math.ceil((Date.now() - startedAt) / 1000);
    return query(toExpression(`${elapsedSeconds}s`));
  });
  for (const { metric, value } of series) {
    console.log(`   ${JSON.stringify(metric)} ${value[1]}`);
  }
};

const sendRequests = async (traceId: string) => {
  const submit = {
    project: 'immich',
    category: 'bug',
    title: 'Upload fails',
    description: 'The upload button does nothing.',
    turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX',
  };
  const requests: [string, RequestInit][] = [
    [
      '/v1/submit',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', traceparent: `00-${traceId}-${'1'.repeat(16)}-01` },
        body: JSON.stringify(submit),
      },
    ],
    ['/health', {}],
    ['/v1/feedback', { headers: { authorization: 'Bearer fbk_unknown' } }],
    ['/v1/unknown', {}],
  ];
  for (const [pathname, init] of requests) {
    const response = await fetch(`${workerUrl}${pathname}`, init);
    await response.text();
    console.log(`${init.method ?? 'GET'} ${pathname} ${response.status} ${response.headers.get('server-timing')}`);
  }
};

const pollTrace = async (traceId: string) => {
  const spans = await poll('trace with child spans', async () => {
    type JaegerTrace = { data: { spans: { operationName: string; references?: { spanID: string }[] }[] }[] };
    const response = await gateway(`/traces/select/jaeger/api/traces/${traceId}`);
    const { data } = (await response.json()) as JaegerTrace;
    return data[0].spans.length > 1 ? data[0].spans : null;
  });
  for (const { operationName } of spans) {
    console.log(`   ${operationName}`);
  }
};

const startWorker = () => {
  mkdirSync('../web/build', { recursive: true });
  execFileSync('wrangler', ['d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', statePath], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const { port } = new URL(workerUrl);
  const options = ['--port', port, '--persist-to', statePath, '--env-file', envFile];
  return spawn('wrangler', ['dev', ...options], { detached: true, stdio: ['ignore', 'ignore', 'inherit'] });
};

const stopWorker = (worker: ChildProcess | null) => {
  if (worker?.pid !== undefined && worker.exitCode === null) {
    process.kill(-worker.pid);
  }
};

let worker: ChildProcess | null = null;
try {
  compose('up', '--detach', ...services);
  await poll('metrics store', () => isOk(gateway('/select/0/prometheus/api/v1/query?query=1')));
  await poll('serverless aggregator', () => isOk(gateway('/serverless/insert/influx/write', { method: 'POST' })));
  await poll('traces store', () => isOk(gateway('/traces/select/jaeger/api/services')));

  worker = startWorker();
  await poll('worker', () => isOk(fetch(`${workerUrl}/health`)));

  const traceId = randomBytes(16).toString('hex');
  await sendRequests(traceId);
  await poll('cron trigger', () => isOk(fetch(`${workerUrl}/cdn-cgi/local/scheduled`)));

  await pollQuery('heartbeat', (window) => `last_over_time(feedback_heartbeat{${identity}}[${window}])`);
  await pollTrace(traceId);
  await pollQuery(
    'submit response',
    (window) =>
      `sum_over_time({__name__="feedback_http_response:1m_sum_samples",method="POST",path="/v1/submit",status="201",${identity}}[${window}])`,
  );
  await pollQuery(
    'p95 request duration in ms',
    (window) =>
      `histogram_quantile(0.95, sum by (vmrange) (sum_over_time({__name__="feedback_http_request_duration_bucket:1m_sum_samples",${identity}}[${window}])))`,
  );
} finally {
  stopWorker(worker);
  compose('rm', '--stop', '--force', '--volumes', ...services);
  rmSync(statePath, { recursive: true, force: true });
}
