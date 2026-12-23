import { randomBytes } from 'k6/crypto';
import { commonWords } from '../server/scripts/scale.ts';

const kibibyte = 1024;
const screenshotBytes = { min: 200 * kibibyte, max: 500 * kibibyte };
const largeFileBytes = 4.8 * kibibyte * kibibyte;
const maxDescriptionLength = 10_000;
const boundary = 'feedback-load-test-boundary';
const signatures = { png: [137, 80, 78, 71, 13, 10, 26, 10], jpeg: [255, 216, 255, 224] };
const logLine = '2026-12-22T10:00:00.000Z ERROR upload failed: connection reset by peer, retrying in 5 seconds\n';

const below = (limit) => Math.floor(Math.random() * limit);
const pick = (values) => values[below(values.length)];
const newWords = (count) => Array.from({ length: count }, () => pick(commonWords)).join(' ');
const normal = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());

const newDescription = () => {
  const typicalLength = Math.round(600 * Math.exp(1.1 * normal()));
  const length = Math.min(maxDescriptionLength, Math.max(12, typicalLength));
  return newWords(Math.ceil(length / 4))
    .slice(0, length)
    .trim();
};

const toAscii = (text) => Uint8Array.from(text, (char) => char.codePointAt(0));

const newImage = (signature, size) => {
  const bytes = new Uint8Array(randomBytes(size));
  bytes.set(signature);
  return bytes;
};

const once = (create) => {
  let value;
  return () => (value ??= create());
};

const getScreenshot = once(() => newImage(signatures.png, screenshotBytes.max));
const getLargeFiles = once(() => [
  { name: 'screenshot.png', type: 'image/png', bytes: newImage(signatures.png, largeFileBytes) },
  { name: 'photo.jpg', type: 'image/jpeg', bytes: newImage(signatures.jpeg, largeFileBytes) },
  {
    name: 'app.log',
    type: 'text/plain',
    bytes: toAscii(logLine.repeat(Math.floor(largeFileBytes / logLine.length))),
  },
]);

const newScreenshots = () => {
  const size = screenshotBytes.min + below(screenshotBytes.max - screenshotBytes.min);
  return [{ name: 'screenshot.png', type: 'image/png', bytes: getScreenshot().subarray(0, size) }];
};

const newTypedFields = () => {
  const takenAt = '2026-12-19T10:00:00.000Z';
  const tags = Object.fromEntries(Array.from({ length: 80 }, (_, index) => [`Tag${index}`, newWords(3)]));
  return {
    project: 'immich',
    kind: 'datetime',
    data: {
      version: 1,
      fileName: 'IMG_0001.jpg',
      fileType: 'image/jpeg',
      evidence: { tags, sidecarTags: null, file: { createdAt: takenAt, modifiedAt: takenAt, birthtime: null } },
      result: null,
      previous: null,
      verdict: 'new-correct',
      expected: null,
    },
  };
};

const builders = {
  text: {},
  typed: { newFields: newTypedFields },
  screenshot: { newFiles: newScreenshots },
  'three-files': { newFiles: getLargeFiles },
};

const mix = __ENV.REPORT_MIX ?? 'text=79,typed=10,screenshot=10,three-files=1';

export const reportTypes = Object.fromEntries(
  mix.split(',').map((share) => {
    const [name, percent] = share.split('=', 2);
    return [name, { ...builders[name], percent: Number(percent) }];
  }),
);

export const newReport = (type, { label, runId }) => {
  const { newFields = () => ({}), newFiles = () => [] } = reportTypes[type];
  return {
    fields: {
      project: pick(['immich', 'immich', 'immich', 'futo-notes']),
      category: pick(['bug', 'bug', 'bug', 'feature', 'question', 'other']),
      title: `${newWords(5)} ${label}`,
      description: newDescription(),
      appVersion: '2.4.0',
      platform: pick(['web', 'android', 'ios', 'server']),
      traceId: runId,
      turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX',
      ...newFields(),
    },
    files: newFiles(),
  };
};

export const toRequest = ({ fields, files }) => {
  const json = JSON.stringify(fields);
  return files.length === 0
    ? { contentType: 'application/json', body: json }
    : { contentType: `multipart/form-data; boundary=${boundary}`, body: toMultipart(json, files) };
};

const toMultipart = (json, files) => {
  const chunks = [toAscii(`--${boundary}\r\nContent-Disposition: form-data; name="body"\r\n\r\n${json}`)];
  for (const { name, type, bytes } of files) {
    const disposition = `Content-Disposition: form-data; name="attachment"; filename="${name}"`;
    chunks.push(toAscii(`\r\n--${boundary}\r\n${disposition}\r\nContent-Type: ${type}\r\n\r\n`), bytes);
  }
  chunks.push(toAscii(`\r\n--${boundary}--\r\n`));

  const body = new Uint8Array(chunks.reduce((size, { length }) => size + length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  return body.buffer;
};
