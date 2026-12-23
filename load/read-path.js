import { check } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';
import { rareWord, sessionToken } from '../server/scripts/scale.ts';
import { commentCounts, searches } from './scenarios.ts';

const baseUrl = __ENV.BASE_URL ?? 'http://localhost:8791';
const seconds = Number(__ENV.SECONDS ?? 10);
const budgetMs = Number(__ENV.BUDGET_MS ?? 300);
const params = {
  headers: { authorization: `Bearer ${__ENV.API_KEY ?? 'fbk_local-load-test'}`, 'content-type': 'application/json' },
};
const admin = { headers: { cookie: `__Host-feedback_access_token=${__ENV.SESSION_TOKEN ?? sessionToken}` } };
const changes = [
  { status: 'open' },
  { status: 'closed', closeReason: 'resolved' },
  { status: 'closed', closeReason: 'spam' },
];
const closeReasons = ['resolved', 'not-planned', 'duplicate', 'spam'];
const toCommentPool = (count) => `comments-${count}`;
const pick = (values) => values[Math.floor(Math.random() * values.length)];

const toScenarioName = (name) => name.replaceAll(' ', '-');
const queries = Object.fromEntries(searches.map(({ name, query }) => [toScenarioName(name), query]));
const requests = {
  'updated-polling-loop': { exec: 'poll' },
  'list-next-page': { exec: 'listNextPage' },
  'one-report-by-id': { exec: 'searchById' },
  'list-projects': { exec: 'listProjects' },
  'one-project': { exec: 'getProject' },
  'auth-status': { exec: 'getAuthStatus' },
  'list-API-keys': { exec: 'listApiKeys' },
  config: { exec: 'getConfig' },
  'download-an-attachment': { exec: 'download' },
  'detail-of-a-typed-report': { exec: 'getDetail', env: { POOL: 'typed' } },
  ...Object.fromEntries(
    commentCounts
      .toSorted((a, b) => a - b)
      .map((count) => [`detail-with-${count}-comments`, { exec: 'getDetail', env: { POOL: toCommentPool(count) } }]),
  ),
  'patch-status': { exec: 'patchStatus' },
  'close-with-a-reason': { exec: 'close' },
  'mark-read': { exec: 'markRead' },
  'create-a-comment': { exec: 'createComment', env: { POOL: 'newest', EXPECTED_STATUS: '201' } },
  'create-a-comment-at-the-cap': {
    exec: 'createComment',
    env: { POOL: toCommentPool(Math.max(...commentCounts)), EXPECTED_STATUS: '400' },
  },
};
const names = [...Object.keys(queries), ...Object.keys(requests)];

export const toReadScenarios = (toSchedule) =>
  Object.fromEntries(
    names.map((name, index) => [
      name,
      {
        ...toSchedule(index),
        gracefulStop: '2s',
        ...(requests[name] ?? { exec: 'search', env: { QUERY: queries[name] } }),
      },
    ]),
  );

export const readThresholds = {
  checks: ['rate===1'],
  ...Object.fromEntries(names.map((name) => [`http_req_duration{scenario:${name}}`, [`p(95)<${budgetMs}`]])),
};

export const options = {
  summaryTrendStats: ['med', 'p(95)', 'p(99)', 'max', 'count'],
  scenarios: toReadScenarios((index) => ({
    executor: 'constant-vus',
    vus: 2,
    duration: `${seconds}s`,
    startTime: `${index * (seconds + 2)}s`,
  })),
  thresholds: readThresholds,
};

const send = (method, path, { body = null, expectedStatus = 200 } = {}) => {
  const response = http.request(method, `${baseUrl}/v1${path}`, body && JSON.stringify(body), params);
  check(response, { 'answers with the expected status': ({ status }) => status === expectedStatus });
  return response.json();
};

const search = (query) => send('GET', `/feedback?${query}`);

const getIds = (query) => search(query).items.map(({ id }) => id);

const getAttachmentPaths = (ids) =>
  ids
    .map((id) => send('GET', `/feedback/${id}`))
    .flatMap(({ id, attachments }) => attachments.map((attachment) => `/feedback/${id}/attachments/${attachment.id}`));

export const setup = () => {
  const reports = getIds(`query=${rareWord}`).map((id) => send('GET', `/feedback/${id}`));
  const getCommented = (count) =>
    reports.filter(({ kind, comments }) => kind === null && comments.length === count).map(({ id }) => id);
  const newest = search('limit=100');
  const newestIds = newest.items.map(({ id }) => id);
  return {
    typed: getIds('kind=datetime&limit=100'),
    newest: newestIds,
    nextCursor: newest.nextCursor,
    attachmentPaths: getAttachmentPaths(newestIds),
    ...Object.fromEntries(commentCounts.map((count) => [toCommentPool(count), getCommented(count)])),
  };
};

const searchScenario = () => search(__ENV.QUERY);
export { searchScenario as search };

let cursor = null;
export const poll = () => {
  const { nextCursor } = search(cursor === null ? 'order=updated' : `order=updated&cursor=${cursor}`);
  cursor = nextCursor;
};

export const listNextPage = ({ nextCursor }) => search(`cursor=${nextCursor}`);

export const searchById = ({ newest }) => search(`id=${pick(newest)}`);

export const listProjects = () => send('GET', '/projects');

export const getProject = () => send('GET', '/projects?id=immich');

export const getConfig = () => send('GET', '/config');

const get = (path, options) => {
  const response = http.get(`${baseUrl}/v1${path}`, options);
  check(response, { 'answers with the expected status': ({ status }) => status === 200 });
};

export const getAuthStatus = () => get('/auth/status', admin);

export const listApiKeys = () => get('/api-keys', admin);

export const download = ({ attachmentPaths }) => get(pick(attachmentPaths), { ...params, responseType: 'none' });

export const getDetail = (pools) => send('GET', `/feedback/${pick(pools[__ENV.POOL])}`);

export const patchStatus = ({ newest }) => send('PATCH', `/feedback/${pick(newest)}`, { body: pick(changes) });

const takeTurn = (ids) => {
  const { iterationInTest } = exec.scenario;
  return { id: ids[iterationInTest % ids.length], round: Math.floor(iterationInTest / ids.length) };
};

export const close = ({ newest }) => {
  const { id, round } = takeTurn(newest);
  const body = { status: 'closed', closeReason: closeReasons[round % closeReasons.length] };
  send('PATCH', `/feedback/${id}`, { body });
};

export const markRead = ({ newest }) => {
  const { id, round } = takeTurn(newest);
  send('PATCH', `/feedback/${id}`, { body: { isRead: round % 2 === 1 } });
};

export const createComment = (pools) =>
  send('POST', `/feedback/${pick(pools[__ENV.POOL])}/comments`, {
    body: { body: 'Looking into it.' },
    expectedStatus: Number(__ENV.EXPECTED_STATUS),
  });

export const toReadSummary = (metrics) => {
  const rows = names.map((name) => {
    const { values, thresholds } = metrics[`http_req_duration{scenario:${name}}`];
    const isOk = Object.values(thresholds).every(({ ok }) => ok);
    const times = ['med', 'p(95)', 'p(99)', 'max'].map((stat) => values[stat].toFixed(1));
    return `| ${[name.replaceAll('-', ' '), ...times, values.count, isOk ? 'pass' : 'FAIL'].join(' | ')} |`;
  });
  const { passes, fails } = metrics.checks.values;
  const head = '| scenario | p50 ms | p95 ms | p99 ms | max ms | requests | budget |\n|---|---|---|---|---|---|---|';
  return `${head}\n${rows.join('\n')}\n\nchecks: ${passes} passed, ${fails} failed\n`;
};

export const handleSummary = ({ metrics }) => ({ stdout: toReadSummary(metrics) });
