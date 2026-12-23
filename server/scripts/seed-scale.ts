import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { globSync, readFileSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { v7 } from 'uuid';
import { getPlatformProxy } from 'wrangler';
import { commentCounts } from '../../load/scenarios.ts';
import { searchIndexSql } from '../src/schema/search-index.ts';
import {
  apiKeySecret,
  busyAddresses,
  commonWords,
  persistPath,
  rareWord,
  rareWordReports,
  sessionToken,
} from './scale.ts';

const day = 24 * 60 * 60 * 1000;
const spanMs = 2 * 365 * day;
const triageWindowMs = 60 * day;
const maxTitleLength = 200;
const maxDescriptionLength = 10_000;
const maxCommentLength = 4000;
const maxTypicalComments = 60;
const commentWindowMs = 14 * day;
const typedReportsWithData = 500;
const attachmentsWithFile = 500;
const attachmentFileBytes = 100_000;

const shares = {
  typed: 0.2,
  attachment: 0.1,
  deleted: 0.02,
  spam: 0.05,
  closedRecent: 0.35,
  closedOld: 0.85,
  readOpen: 0.2,
  addressless: 0.1,
  commented: 0.15,
};

const count = Number(process.argv[2] ?? 1_000_000);
if (!Number.isSafeInteger(count) || count < 1) {
  throw new Error('The report count must be a positive whole number');
}

const startedAt = Date.now();
const log = (message: string) => console.log(`${((Date.now() - startedAt) / 1000).toFixed(0)}s ${message}`);

const newRandom = (seed: number) => {
  let state = seed;
  return () => {
    state = Math.imul(state + 1_831_565_813, 1);
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
};

const random = newRandom(20_261_222);
const randomAddress = newRandom(20_261_223);
const below = (limit: number) => Math.floor(random() * limit);
const pick = <T>(values: readonly T[]) => values[below(values.length)];
const isChosen = (share: number) => random() < share;
const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const logNormal = (median: number, sigma: number) => Math.round(median * Math.exp(sigma * normal()));

const syllables =
  'ba be bo ca co da de di fa fi ga go ha he ja ka ke la le lo ma me mi na ne no pa pe pi ra re ri sa se si ta te ti va ve wa za'.split(
    ' ',
  );
const tailWords = Array.from({ length: 30_000 }, (_, index) => {
  const word = Array.from({ length: 2 + (index % 3) }, () => pick(syllables)).join('');
  return index % 5 === 0 ? `${word}${below(1000)}` : word;
});
const vocabulary = [...commonWords, ...tailWords];

const tableSize = 2 ** 20;
const wordTable = new Uint16Array(tableSize);
const harmonic = vocabulary.reduce((sum, _, index) => sum + 1 / (index + 8), 0);
let filled = 0;
let cumulative = 0;
for (const index of vocabulary.keys()) {
  cumulative += 1 / (index + 8) / harmonic;
  const end = Math.min(tableSize, Math.round(cumulative * tableSize));
  wordTable.fill(index, filled, end);
  filled = end;
}
const word = () => vocabulary[wordTable[below(tableSize)]];

const newText = (targetLength: number) => {
  let text = '';
  while (text.length < targetLength) {
    const sentence = Array.from({ length: 4 + below(14) }, word).join(' ');
    text += `${sentence[0].toUpperCase()}${sentence.slice(1)}.${isChosen(0.15) ? '\n\n' : ' '}`;
  }
  return text.slice(0, targetLength).trim();
};

type Registry = { projects: { id: string; kinds?: { id: string }[] }[] };

const { projects }: Registry = JSON.parse(readFileSync('../projects.json', 'utf8'));
const typedProjects = projects.filter(({ kinds = [] }) => kinds.length > 0);
const [mainProject, ...otherProjects] = projects;

const categories = ['bug', 'bug', 'bug', 'bug', 'bug', 'feature', 'feature', 'question', 'question', 'other'];
const typedCategories = [...Array.from({ length: 8 }, () => 'correction'), 'bug', 'question'];
const platforms = ['web', 'android', 'android', 'ios', 'ios', 'desktop', 'server', 'other', null];
const triagedReasons = ['resolved', 'resolved', 'resolved', 'not-planned', 'duplicate'];
const commentBot = { type: 'api-key', id: 'triage-bot', name: 'Triage bot' };
const commentAuthors = [
  { type: 'admin', id: 'staff-avery', name: 'Avery Admin' },
  { type: 'admin', id: 'staff-robin', name: 'Robin Reviewer' },
  commentBot,
];
const files = [
  { name: 'screenshot.png', type: 'image/png' },
  { name: 'photo.jpg', type: 'image/jpeg' },
  { name: 'app.log', type: 'text/plain' },
];

const getCloseReason = (ageMs: number) => {
  if (isChosen(shares.spam)) {
    return 'spam';
  }
  return isChosen(ageMs < triageWindowMs ? shares.closedRecent : shares.closedOld) ? pick(triagedReasons) : null;
};

const now = Date.now();

const newHexGroup = () => Math.floor(randomAddress() * 2 ** 16).toString(16);

const newAddress = () => {
  let position = randomAddress();
  for (const { ip, share } of busyAddresses) {
    if (position < share) {
      return ip;
    }
    position -= share;
  }
  return position < shares.addressless ? null : `2001:db8:${newHexGroup()}:${newHexGroup()}::1`;
};

const newReport = (index: number) => {
  const createdMs = Math.floor(now - spanMs + ((index + random()) / count) * spanMs);
  const closeReason = getCloseReason(now - createdMs);
  const isDeleted = isChosen(shares.deleted);
  const isUntouched = closeReason === null && !isDeleted;
  const isTyped = isChosen(shares.typed);
  const project = isTyped ? pick(typedProjects) : isChosen(0.7) ? mainProject : pick(otherProjects);
  return {
    seq: index + 1,
    project: project.id,
    kind: isTyped ? pick(project.kinds ?? []).id : null,
    closeReason,
    isDeleted,
    createdMs,
    updatedMs: isUntouched ? createdMs : Math.min(now, createdMs + Math.floor(random() * 14 * day)),
  };
};

const execute = (file: string, args: string[]) => execFileSync(file, args, { stdio: ['ignore', 'ignore', 'inherit'] });

rmSync(persistPath, { recursive: true, force: true });
execute('wrangler', ['d1', 'migrations', 'apply', 'feedback', '--local', '--persist-to', persistPath]);
const databaseFile = globSync(path.join(persistPath, 'v3/d1/miniflare-D1DatabaseObject/*.sqlite')).find(
  (file) => path.basename(file) !== 'metadata.sqlite',
);
if (!databaseFile) {
  throw new Error('wrangler created no database');
}

const db = new DatabaseSync(databaseFile);
db.prepare('PRAGMA journal_mode = DELETE').all();
db.prepare('PRAGMA journal_mode = OFF').all();
db.prepare('PRAGMA synchronous = OFF').all();
db.prepare('PRAGMA cache_size = -2000000').all();

const insertFeedback = db.prepare(`
  INSERT INTO feedback (
    seq, id, project, kind, category, title, description, app_version, platform, contact_email, trace_id, client_ip, status,
    close_reason, closed_at, read_at, created_at, updated_at, deleted_at, update_seq
  ) VALUES (
    :seq, :id, :project, :kind, :category, :title, :description, :appVersion, :platform, :contactEmail, :traceId, :clientIp, :status,
    :closeReason, :closedAt, :readAt, :createdAt, :updatedAt, :deletedAt, :updateSeq
  )`);
const insertAttachment = db.prepare(`
  INSERT INTO attachment (feedback_id, id, file_name, content_type, size, created_at)
  VALUES (:feedbackId, :id, :fileName, :contentType, :size, :createdAt)`);
const insertComment = db.prepare(`
  INSERT INTO comment (id, feedback_id, author_type, author_id, author_name, body, created_at)
  VALUES (:id, :feedbackId, :authorType, :authorId, :authorName, :body, :createdAt)`);
const insertApiKey = db.prepare(`
  INSERT INTO api_key (id, name, key_hash, permissions, created_at, created_by_id, created_by_name)
  VALUES (:id, :name, :keyHash, :permissions, :createdAt, :createdById, :createdByName)`);
const insertSession = db.prepare(`
  INSERT INTO session (id, token_hash, user_id, name, email, role, created_at, expires_at)
  VALUES (:id, :tokenHash, :userId, :name, :email, :role, :createdAt, :expiresAt)`);

const reports = Array.from({ length: count }, (_, index) => newReport(index));
const updateSeqs = new Uint32Array(count);
for (const [position, { seq }] of reports.toSorted((a, b) => a.updatedMs - b.updatedMs || a.seq - b.seq).entries()) {
  updateSeqs[seq - 1] = position + 1;
}
log(`planned ${count} reports`);

const rareEvery = Math.max(1, Math.floor(count / rareWordReports));
const typedIds: string[] = [];
const attachmentKeys: string[] = [];
const ids: string[] = [];

const isRare = (seq: number) => seq % rareEvery === 0;

const getCommentCount = (seq: number) => {
  if (isRare(seq)) {
    return commentCounts[(seq / rareEvery) % commentCounts.length];
  }

  return isChosen(shares.commented) ? clamp(logNormal(2, 0.8), 1, maxTypicalComments) : 0;
};

const pickCommentAuthor = (seq: number) => {
  const author = pick(commentAuthors);
  return isRare(seq) ? commentBot : author;
};

db.exec('BEGIN');
for (const { seq, project, kind, closeReason, isDeleted, createdMs, updatedMs } of reports) {
  const id = v7({ msecs: createdMs });
  ids.push(id);
  const createdAt = new Date(createdMs).toISOString();
  const updatedAt = new Date(updatedMs).toISOString();
  const isClosed = closeReason !== null;
  const title = newText(clamp(logNormal(40, 0.5), 6, maxTitleLength));
  const description = newText(clamp(logNormal(600, 1.1), 12, maxDescriptionLength));
  insertFeedback.run({
    seq,
    id,
    project,
    kind,
    category: pick(kind === null ? categories : typedCategories),
    title,
    description: seq % rareEvery === 0 ? `${rareWord} ${description}`.slice(0, maxDescriptionLength) : description,
    appVersion: isChosen(0.6) ? `2.${below(12)}.${below(6)}` : null,
    platform: pick(platforms),
    contactEmail: isChosen(0.4) ? `user${below(400_000)}@example.com` : null,
    traceId: isChosen(0.2) ? `trace-${below(2 ** 31).toString(16)}` : null,
    clientIp: newAddress(),
    status: isClosed ? 'closed' : 'open',
    closeReason,
    closedAt: isClosed ? updatedAt : null,
    readAt: isClosed || isChosen(shares.readOpen) ? updatedAt : null,
    createdAt,
    updatedAt,
    deletedAt: isDeleted ? updatedAt : null,
    updateSeq: updateSeqs[seq - 1],
  });
  if (isChosen(shares.attachment)) {
    for (const file of files.slice(0, 1 + below(files.length))) {
      const attachmentId = v7({ msecs: createdMs });
      if (!isDeleted) {
        attachmentKeys.push(`feedback/${id}/${attachmentId}`);
      }
      insertAttachment.run({
        feedbackId: id,
        id: attachmentId,
        fileName: file.name,
        contentType: file.type,
        size: 20_000 + below(4_000_000),
        createdAt,
      });
    }
  }
  if (kind !== null && !isDeleted) {
    typedIds.push(id);
  }
  if (seq % 100_000 === 0) {
    log(`stored ${seq} reports`);
  }
}
for (const { seq, createdMs } of reports) {
  const times = Array.from({ length: getCommentCount(seq) }, () =>
    Math.min(now, createdMs + below(commentWindowMs)),
  ).toSorted((a, b) => a - b);
  for (const msecs of times) {
    const author = pickCommentAuthor(seq);
    const bodyLength = clamp(logNormal(120, 0.9), 2, maxCommentLength);
    insertComment.run({
      id: v7({ msecs }),
      feedbackId: ids[seq - 1],
      authorType: author.type,
      authorId: author.id,
      authorName: author.name,
      body: newText(bodyLength),
      createdAt: new Date(msecs).toISOString(),
    });
  }
}
log('stored the comments');
insertApiKey.run({
  id: v7(),
  name: 'Load test',
  keyHash: createHash('sha256').update(apiKeySecret).digest('hex'),
  permissions: JSON.stringify([
    'feedback.read',
    'feedback.update',
    'comment.create',
    'contact.read',
    'ip.read',
    'attachment.read',
  ]),
  createdAt: new Date(now).toISOString(),
  createdById: 'load-test',
  createdByName: 'Load test',
});
insertSession.run({
  id: v7(),
  tokenHash: createHash('sha256').update(sessionToken).digest('hex'),
  userId: 'load-test',
  name: 'Load test',
  email: 'load-test@example.com',
  role: 'admin',
  createdAt: new Date(now).toISOString(),
  expiresAt: new Date(now + spanMs).toISOString(),
});
db.exec('COMMIT');

db.exec(searchIndexSql);
log('indexed the search table');

const measure = (sql: string) => Object.values(db.prepare(sql).get() ?? {}).map(Number)[0];
const summary = {
  reports: measure('SELECT COUNT(*) FROM feedback'),
  searchable: measure('SELECT COUNT(*) FROM feedback WHERE deleted_at IS NULL'),
  attachments: measure('SELECT COUNT(*) FROM attachment'),
  comments: measure('SELECT COUNT(*) FROM comment'),
  commentedReports: measure('SELECT COUNT(DISTINCT feedback_id) FROM comment'),
  reportsAtCommentCap: measure(
    'SELECT COUNT(*) FROM (SELECT feedback_id FROM comment GROUP BY feedback_id HAVING COUNT(*) = 200)',
  ),
  meanDescriptionLength: Math.round(measure('SELECT AVG(LENGTH(description)) FROM feedback')),
};
db.prepare('PRAGMA journal_mode = WAL').all();
db.close();

const { env, dispose } = await getPlatformProxy<Env>({ persist: { path: path.join(persistPath, 'v3') } });
const data = JSON.stringify({ version: 1, fileName: 'IMG_0001.jpg', verdict: 'new-correct' });
for (const id of typedIds.slice(-typedReportsWithData)) {
  await env.ATTACHMENTS.put(`feedback/${id}/data.json`, data, { httpMetadata: { contentType: 'application/json' } });
}
const attachmentFile = new Uint8Array(attachmentFileBytes);
for (const key of attachmentKeys.slice(-attachmentsWithFile)) {
  await env.ATTACHMENTS.put(key, attachmentFile);
}
await dispose();

const { size } = statSync(databaseFile);
log('done');
console.table({
  ...summary,
  databaseFile,
  databaseGigabytes: Number((size / 1e9).toFixed(2)),
  bytesPerReport: Math.round(size / count),
});
