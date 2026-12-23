import { commentCounts, searches } from '../../load/scenarios.ts';
import { createScaleCopy, startScaleWorker } from './scale-copy.ts';
import { apiKeySecret, rareWord, sessionToken } from './scale.ts';

type RequestOptions = { method?: string; body?: object; expectedStatus?: number; isAdmin?: boolean };

const origin = 'http://localhost';
const apiKeyHeaders = { authorization: `Bearer ${apiKeySecret}` };
const adminHeaders = { cookie: `__Host-feedback_access_token=${sessionToken}`, origin };

const copy = createScaleCopy();

const startWorker = async () => {
  try {
    return await startScaleWorker(copy.copyPath);
  } catch (error) {
    copy.remove();
    throw error;
  }
};

const worker = await startWorker();
const rows: object[] = [];

const send = async (path: string, { method, body, expectedStatus = 200, isAdmin = false }: RequestOptions = {}) => {
  const startedAt = performance.now();
  const response = await worker.fetch(`${origin}/v1${path}`, {
    method,
    body: body && JSON.stringify(body),
    headers: { ...(isAdmin ? adminHeaders : apiKeyHeaders), 'content-type': 'application/json' },
  });
  const text = await response.text();
  if (response.status !== expectedStatus) {
    throw new Error(`${path} answered ${response.status}: ${text}`);
  }

  const isJson = response.headers.get('content-type')?.startsWith('application/json') && text !== '';
  return { response, body: isJson ? JSON.parse(text) : {}, ms: Math.round(performance.now() - startedAt) };
};

const measure = async (name: string, path: string, options?: RequestOptions) => {
  const { response, body, ms } = await send(path, options);
  const getMeter = (meter: string) => Number(response.headers.get(`x-${meter}`));
  rows.push({
    name,
    rowsRead: getMeter('rows-read'),
    rowsWritten: getMeter('rows-written'),
    roundTrips: getMeter('round-trips'),
    ms,
    items: body.items?.length ?? 1,
  });
  return body;
};

type Report = {
  id: string;
  kind: string | null;
  isRead: boolean;
  attachments: { id: string }[];
  comments: { id: string }[];
};

const getReports = async (query: string): Promise<Report[]> => {
  const { body } = await send(`/feedback?${query}`);
  const details = await Promise.all(body.items.map(({ id }: Report) => send(`/feedback/${id}`)));
  return details.map(({ body }) => body);
};

const requireReport = (reports: Report[], isWanted: (report: Report) => boolean) => {
  const report = reports.find((report) => isWanted(report));
  if (!report) {
    throw new Error('The seed has no such report');
  }

  return `/feedback/${report.id}`;
};

try {
  for (const { name, query } of searches) {
    await measure(name, `/feedback?${query}`);
  }

  const { body: newest } = await send('/feedback?limit=100');
  await measure('list next page', `/feedback?cursor=${newest.nextCursor}`);
  await measure('one report by id', `/feedback?id=${newest.items[0].id}`);

  const { body: updated } = await send('/feedback?order=updated&limit=100');
  await measure('updated next page', `/feedback?order=updated&cursor=${updated.nextCursor}`);
  await measure('list projects', '/projects');
  await measure('one project', '/projects?id=immich');

  const typed = await getReports('kind=datetime&limit=1');
  await measure(
    'detail of a typed report',
    requireReport(typed, () => true),
  );

  const threads = await getReports(`query=${rareWord}`);
  for (const count of commentCounts.toSorted((a, b) => a - b)) {
    const path = requireReport(threads, ({ kind, comments }) => kind === null && comments.length === count);
    await measure(`detail with ${count} comments`, path);
    const isFull = count === Math.max(...commentCounts);
    await measure(`create a comment after ${count}`, `${path}/comments`, {
      method: 'POST',
      body: { body: 'Looking into it.' },
      expectedStatus: isFull ? 400 : 201,
    });
  }

  const recent = await getReports('limit=100');
  const attached = recent.find(({ attachments }) => attachments.length > 0);
  if (!attached) {
    throw new Error('The seed has no recent attachment');
  }

  await measure('download an attachment', `/feedback/${attached.id}/attachments/${attached.attachments[0].id}`);

  const open = await getReports('status=open');
  const path = requireReport(open, ({ kind, isRead, comments }) => kind === null && !isRead && comments.length === 0);
  const patch = (name: string, body: object) => measure(name, path, { method: 'PATCH', body });
  await patch('mark read', { isRead: true });
  await patch('close with a reason', { status: 'closed', closeReason: 'resolved' });
  await patch('patch status', { status: 'open' });

  const admin = (name: string, adminPath: string, options: RequestOptions = {}) =>
    measure(name, adminPath, { ...options, isAdmin: true });
  await admin('auth status', '/auth/status');
  await admin('list API keys', '/api-keys');
  const apiKey = await admin('create an API key', '/api-keys', {
    method: 'POST',
    body: { name: 'Measured', permissions: ['feedback.read'] },
    expectedStatus: 201,
  });
  await admin('update an API key', `/api-keys/${apiKey.id}`, { method: 'PATCH', body: { name: 'Renamed' } });
  await admin('delete an API key', `/api-keys/${apiKey.id}`, { method: 'DELETE', expectedStatus: 204 });

  const { body: comment } = await send(`${path}/comments`, {
    method: 'POST',
    body: { body: 'Looking into it.' },
    expectedStatus: 201,
  });
  await admin('delete a comment', `${path}/comments/${comment.id}`, { method: 'DELETE', expectedStatus: 204 });
  await admin('delete a report', path, { method: 'DELETE', expectedStatus: 204 });
  await admin('sign out', '/auth/logout', { method: 'POST' });

  console.table(rows);
} finally {
  await worker.dispose();
  copy.remove();
}
