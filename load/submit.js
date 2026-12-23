import exec from 'k6/execution';
import http from 'k6/http';
import { Counter, Gauge } from 'k6/metrics';
import { newReport, reportTypes, toRequest } from './reports.js';

const baseUrl = __ENV.BASE_URL ?? 'http://localhost:8792';
const runId = __ENV.RUN_ID ?? `load-${Date.now()}`;
const budgetMs = Number(__ENV.SUBMIT_BUDGET_MS ?? 500);
const sustainedSeconds = Number(__ENV.SUSTAINED_SECONDS ?? 300);
const phases = {
  sustained: { rate: Number(__ENV.SUSTAINED_RATE ?? 50), seconds: sustainedSeconds, startSeconds: 0 },
  burst: {
    rate: Number(__ENV.BURST_RATE ?? 200),
    seconds: Number(__ENV.BURST_SECONDS ?? 30),
    startSeconds: sustainedSeconds,
  },
};
export const totalSeconds = phases.burst.startSeconds + phases.burst.seconds;

const accepted = new Counter('submit_accepted');
const acceptedFiles = new Counter('submit_accepted_files');
const refused = new Counter('submit_4xx');
const failed = new Counter('submit_5xx');
const unanswered = new Counter('submit_unanswered');
const acceptedAt = new Gauge('submit_accepted_at');

const minVus = 20;

const toVus = (rate, percent) => Math.max(minVus, Math.ceil((rate * percent) / 100));

export const submitScenarios = Object.fromEntries(
  Object.entries(phases).flatMap(([phase, { rate, seconds, startSeconds }]) =>
    Object.entries(reportTypes).map(([type, { percent }]) => [
      `${phase}-${type}`,
      {
        executor: 'constant-arrival-rate',
        rate: rate * percent,
        timeUnit: '100s',
        duration: `${seconds}s`,
        startTime: `${startSeconds}s`,
        preAllocatedVUs: toVus(rate, percent),
        maxVUs: 2 * toVus(rate, percent),
        exec: 'submit',
        env: { REPORT_TYPE: type },
        tags: { phase, report: type },
      },
    ]),
  ),
);

export const submitThresholds = {
  submit_4xx: ['count===0'],
  submit_5xx: ['count===0'],
  submit_unanswered: ['count===0'],
  dropped_iterations: ['count===0'],
  submit_accepted: ['count>0'],
  ...Object.fromEntries(
    Object.keys(phases).flatMap((phase) => [
      [`http_req_duration{phase:${phase}}`, [`p(95)<${budgetMs}`]],
      [`submit_accepted{phase:${phase}}`, ['count>0']],
      ...Object.keys(reportTypes).map((type) => [`http_req_duration{phase:${phase},report:${type}}`, ['max>=0']]),
    ]),
  ),
};

export const options = {
  summaryTrendStats: ['med', 'p(95)', 'p(99)', 'max', 'count'],
  scenarios: submitScenarios,
  thresholds: submitThresholds,
};

export const submit = () => {
  const { name, iterationInTest } = exec.scenario;
  const report = newReport(__ENV.REPORT_TYPE, { runId, label: `${name}-${iterationInTest}` });
  const { contentType, body } = toRequest(report);
  const { status } = http.post(`${baseUrl}/v1/submit`, body, { headers: { 'content-type': contentType } });
  if (status === 201) {
    accepted.add(1);
    acceptedFiles.add(report.files.length);
    acceptedAt.add(Date.now());
    return;
  }

  toCounter(status).add(1);
};

const toCounter = (status) => {
  if (status === 0) {
    return unanswered;
  }

  return status >= 500 ? failed : refused;
};

const toSubmitResult = (metrics) => {
  const getCount = (name) => metrics[name]?.values.count ?? 0;
  return {
    accepted: getCount('submit_accepted'),
    acceptedFiles: getCount('submit_accepted_files'),
    lastAcceptedAt: metrics.submit_accepted_at?.values.max ?? Date.now(),
    refused: getCount('submit_4xx'),
    failed: getCount('submit_5xx'),
    unanswered: getCount('submit_unanswered'),
    dropped: getCount('dropped_iterations'),
  };
};

export const toSubmitSummary = (metrics) => {
  const toRow = (name, selector, details) => {
    const { values } = metrics[`http_req_duration{${selector}}`];
    const times = ['med', 'p(95)', 'p(99)', 'max'].map((stat) => values[stat].toFixed(1));
    return `| ${[name, ...times, values.count, ...details].join(' | ')} |`;
  };
  const rows = Object.entries(phases).flatMap(([phase, { rate, seconds }]) => {
    const { ok } = Object.values(metrics[`http_req_duration{phase:${phase}}`].thresholds)[0];
    const reached = metrics[`submit_accepted{phase:${phase}}`].values.count / seconds;
    return [
      toRow(phase, `phase:${phase}`, [`${reached.toFixed(1)} of ${rate}`, ok ? 'pass' : 'FAIL']),
      ...Object.keys(reportTypes).map((type) => toRow(`${phase}, ${type}`, `phase:${phase},report:${type}`, ['', ''])),
    ];
  });
  const { accepted, refused, failed, unanswered, dropped } = toSubmitResult(metrics);
  const head =
    '| submit | p50 ms | p95 ms | p99 ms | max ms | requests | accepted/s | budget |\n|---|---|---|---|---|---|---|---|';
  const counts = `accepted: ${accepted}, 4xx: ${refused}, 5xx: ${failed}, no answer: ${unanswered}, not sent: ${dropped}`;
  return `${head}\n${rows.join('\n')}\n\n${counts}\n`;
};

export const toOutput = (metrics, text) => ({
  stdout: text,
  ...(__ENV.RESULT_PATH && { [__ENV.RESULT_PATH]: JSON.stringify(toSubmitResult(metrics)) }),
});

export const handleSummary = ({ metrics }) => toOutput(metrics, toSubmitSummary(metrics));
