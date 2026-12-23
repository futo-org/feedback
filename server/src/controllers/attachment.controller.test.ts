import { submitJson } from '../test/delivery.js';
import { type FeedbackResponseDto, type FeedbackSearchResponseDto, Permission } from '@futo-org/feedback-sdk';
import { fileStub, newFile, newSizedFile } from '@futo-org/feedback-sdk/test/stubs';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  countAttachments,
  downloadAttachment,
  getAttachmentRows,
  listObjectKeys,
  newParts,
  type Part,
  resetAttachments,
  submitFiles,
  submitForm,
  submitRawFile,
} from '../test/attachments.js';
import {
  countFeedback,
  expectValidationError,
  fakeSiteverify,
  getFeedbackRow,
  isoUtcMillis,
  newClientIp,
  newSubmit,
  request,
  uuidV7,
} from '../test/helpers.js';
import {
  anonymous,
  type Caller,
  deleteFeedback,
  getFeedback,
  newApiKey,
  resetFeedback,
  searchFeedback,
  signInAdmin,
  withKey,
} from '../test/triage.js';

const MiB = 1024 * 1024;
const bell = String.fromCodePoint(0x07);
const rightToLeftOverride = String.fromCodePoint(8238);
const emptyFile = () => newFile(new Uint8Array(), 'empty.txt', 'text/plain');

const png = () => newFile(fileStub.png, 'screenshot.png', 'image/png');
const jpeg = () => newFile(fileStub.jpeg, 'photo.jpg', 'image/jpeg');
const log = () => newFile(fileStub.text, 'app.log', 'text/plain');

const snapshotStorage = async () => ({
  feedback: await countFeedback(),
  attachments: await countAttachments(),
  objects: await listObjectKeys(),
});

const getAttachments = async (admin: Caller, id: string) => {
  const response = await getFeedback(admin, id);
  const { attachments }: FeedbackResponseDto = await response.json();
  return attachments;
};

const expectAttachmentNotFound = async (response: Response) => {
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ message: 'Attachment not found' });
};

describe('POST /v1/submit with attachments', () => {
  let siteverify: ReturnType<typeof fakeSiteverify>;

  beforeEach(() => {
    siteverify = fakeSiteverify();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('stores the report and one object and row per file', async () => {
    const response = await submitForm(newParts(newSubmit(), [png(), jpeg(), log()]));

    expect(response.status).toBe(201);
    const { id } = await response.json<{ id: string }>();
    expect(await getFeedbackRow(id)).toMatchObject({ id, title: 'Upload fails' });
    const rows = await getAttachmentRows(id);
    expect(rows).toEqual([
      {
        id: expect.stringMatching(uuidV7),
        feedback_id: id,
        file_name: 'screenshot.png',
        content_type: 'image/png',
        size: fileStub.png.byteLength,
        created_at: expect.stringMatching(isoUtcMillis),
      },
      expect.objectContaining({ file_name: 'photo.jpg', content_type: 'image/jpeg', size: fileStub.jpeg.byteLength }),
      expect.objectContaining({ file_name: 'app.log', content_type: 'text/plain', size: fileStub.text.byteLength }),
    ]);
    const keys = await listObjectKeys();
    for (const row of rows) {
      expect(keys).toContain(`feedback/${id}/${String(row.id)}`);
    }
  });

  it('accepts a multipart report without files', async () => {
    const response = await submitForm(newParts());

    expect(response.status).toBe(201);
    const { id } = await response.json<{ id: string }>();
    expect(await getFeedbackRow(id)).toMatchObject({ title: 'Upload fails', status: 'open' });
    expect(await getAttachmentRows(id)).toEqual([]);
  });

  it('keeps accepting a json report', async () => {
    const before = await snapshotStorage();

    const response = await submitJson(newSubmit());

    expect(response.status).toBe(201);
    const after = await snapshotStorage();
    expect(after).toEqual({ ...before, feedback: Number(before.feedback) + 1 });
  });

  it('accepts a file of exactly 5 MiB', async () => {
    const response = await submitForm(newParts(newSubmit(), [newSizedFile(5 * MiB)]));

    expect(response.status).toBe(201);
  });

  it('stores a PNG declared as text by its detected type', async () => {
    const response = await submitForm(newParts(newSubmit(), [newFile(fileStub.png, 'notes.txt', 'text/plain')]));

    expect(response.status).toBe(201);
    const { id } = await response.json<{ id: string }>();
    expect(await getAttachmentRows(id)).toEqual([
      expect.objectContaining({ file_name: 'notes.txt.png', content_type: 'image/png' }),
    ]);
  });

  it.each<[string, Part[], string]>([
    ['4 files', newParts(newSubmit(), [png(), png(), png(), png()]), 'attachments'],
    ['a file over 5 MiB', newParts(newSubmit(), [png(), newSizedFile(5 * MiB + 1)]), 'attachments.1'],
    ['an empty file', newParts(newSubmit(), [emptyFile()]), 'attachments.0'],
    ['a PDF', newParts(newSubmit(), [newFile(fileStub.pdf, 'report.pdf', 'application/pdf')]), 'attachments.0'],
    ['an SVG', newParts(newSubmit(), [log(), newFile(fileStub.svg, 'logo.svg', 'image/svg+xml')]), 'attachments.1'],
    [
      'HTML named and declared as PNG',
      newParts(newSubmit(), [newFile(fileStub.html, 'screenshot.png', 'image/png')]),
      'attachments.0',
    ],
    ['text with a NUL byte', newParts(newSubmit(), [newFile(fileStub.textWithNul, 'app.log')]), 'attachments.0'],
    ['invalid UTF-8', newParts(newSubmit(), [newFile(fileStub.invalidUtf8, 'app.log')]), 'attachments.0'],
    ['two body parts', [...newParts(), ['body', JSON.stringify(newSubmit())]], 'body'],
    ['an unexpected part', [...newParts(), ['comment', 'hello']], 'comment'],
    ['an attachment part sent as text', [...newParts(), ['attachment', 'hello']], 'attachment'],
  ])('rejects %s and stores nothing', async (_, parts, path) => {
    const before = await snapshotStorage();

    const response = await submitForm(parts);

    await expectValidationError(response, path);
    expect(await snapshotStorage()).toEqual(before);
  });

  it.each<[string, Part[], string]>([
    ['a missing body part', [['attachment', png()]], 'body'],
    ['a body part sent as a file', [['body', newFile(fileStub.text, 'body.json')]], 'body'],
    ['an invalid report in the body part', newParts(newSubmit({ title: 'ab' }), [png()]), 'title'],
  ])('rejects %s before the token is spent', async (_, parts, path) => {
    const before = await snapshotStorage();

    const response = await submitForm(parts);

    await expectValidationError(response, path);
    expect(await snapshotStorage()).toEqual(before);
    expect(siteverify.spy).not.toHaveBeenCalled();
  });

  it('rejects a body part that is not JSON', async () => {
    const response = await submitForm([['body', '{"project":']]);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ message: 'Invalid JSON' });
  });

  it('rejects a body part over 512 KiB', async () => {
    const description = 'x'.repeat(512 * 1024);

    const response = await submitForm(newParts(newSubmit({ description })));

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ message: 'Payload too large' });
  });

  it.each([
    ['a path', '../../etc/passwd', 'passwd.txt'],
    ['a windows path', String.raw`C:\Users\avery\Desktop\app.log`, 'app.log'],
    ['a direction override', `gol${rightToLeftOverride}.exe`, 'gol.exe.txt'],
    ['300 characters', `${'a'.repeat(296)}.log`, `${'a'.repeat(251)}.txt`],
    ['only a folder', 'logs/', 'attachment.txt'],
    ['only dots', '..', 'attachment.txt'],
  ])('keeps a file name with %s for display only', async (_, name, expected) => {
    const response = await submitForm(newParts(newSubmit(), [newFile(fileStub.text, name, 'text/plain')]));

    expect(response.status).toBe(201);
    const { id } = await response.json<{ id: string }>();
    const [row] = await getAttachmentRows(id);
    expect(row.file_name).toBe(expected);
    expect(await listObjectKeys()).toContain(`feedback/${id}/${String(row.id)}`);
  });

  it.each([
    ['control characters and quotes', `filename="app\t${bell}` + String.raw`\"x\".log"`, 'app"x".log'],
    ['only control characters', `filename="\t${bell}"`, 'attachment.txt'],
  ])('keeps a raw file name with %s for display only', async (_, parameter, expected) => {
    const response = await submitRawFile(parameter, fileStub.text);

    expect(response.status).toBe(201);
    const { id } = await response.json<{ id: string }>();
    const [row] = await getAttachmentRows(id);
    expect(row.file_name).toBe(expected);
  });

  it.each([
    ['crash-log.txt.bat', fileStub.text, 'crash-log.txt.bat.txt'],
    ['report.hta', fileStub.text, 'report.hta.txt'],
    ['log', fileStub.text, 'log.txt'],
    ['photo.jpeg', fileStub.jpeg, 'photo.jpeg'],
    ['PHOTO.JPG', fileStub.jpeg, 'PHOTO.JPG'],
    ['photo.png', fileStub.jpeg, 'photo.png.jpg'],
    ['photo.webp', fileStub.webp, 'photo.webp'],
    ['photo.svg', fileStub.webp, 'photo.svg.webp'],
  ])('names %s after its detected type', async (name, bytes, expected) => {
    const id = await submitFiles([newFile(bytes, name)]);

    const [row] = await getAttachmentRows(id);

    expect(row.file_name).toBe(expected);
  });

  it('rejects a file part with an empty file name', async () => {
    const before = await snapshotStorage();

    const response = await submitRawFile('filename=""', fileStub.text);

    await expectValidationError(response, 'attachment');
    expect(await snapshotStorage()).toEqual(before);
  });

  it('rejects a declared length over the multipart limit before reading', async () => {
    const before = await snapshotStorage();
    const empty = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.close();
      },
    });

    const response = await request('/v1/submit', {
      method: 'POST',
      headers: {
        'CF-Connecting-IP': newClientIp(),
        'content-type': 'multipart/form-data; boundary=x',
        'content-length': String(512 * 1024 + 3 * 5 * MiB + 64 * 1024 + 1),
      },
      body: empty,
    });

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ message: 'Payload too large' });
    expect(await snapshotStorage()).toEqual(before);
  });

  it('rejects a streamed multipart body over the limit', async () => {
    const chunk = new Uint8Array(MiB).fill(0x61);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let index = 0; index < 16; index++) {
          controller.enqueue(chunk);
        }
        controller.close();
      },
    });

    const response = await request('/v1/submit', {
      method: 'POST',
      headers: { 'CF-Connecting-IP': newClientIp(), 'content-type': 'multipart/form-data; boundary=x' },
      body,
    });

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ message: 'Payload too large' });
  });

  it('stores nothing when turnstile rejects the token', async () => {
    const before = await snapshotStorage();

    const response = await submitForm(newParts(newSubmit({ turnstileToken: 'forged-token' }), [png(), log()]));

    expect(response.status).toBe(403);
    expect(await snapshotStorage()).toEqual(before);
  });

  it.each([
    ['answers 5xx', () => Promise.resolve(new Response('upstream error', { status: 502 }))],
    ['cannot be reached', () => Promise.reject(new TypeError('Network connection lost.'))],
  ])('stores nothing when siteverify %s', async (_, answer) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    siteverify.spy.mockImplementationOnce(answer);
    const before = await snapshotStorage();

    const response = await submitForm(newParts(newSubmit(), [png(), log()]));

    expect(response.status).toBe(503);
    expect(await snapshotStorage()).toEqual(before);
  });
});

describe('GET /v1/feedback/:id/attachments/:attachmentId', () => {
  let admin: Caller;

  beforeEach(async () => {
    await resetAttachments();
    await resetFeedback();
    admin = await signInAdmin();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns each file byte for byte', async () => {
    const id = await submitFiles([png(), jpeg(), log()]);
    const attachments = await getAttachments(admin, id);

    const bodies = await Promise.all(
      attachments.map(async (attachment) => {
        const response = await downloadAttachment(admin, id, attachment.id);
        return new Uint8Array(await response.arrayBuffer());
      }),
    );

    expect(bodies).toEqual([fileStub.png, fileStub.jpeg, fileStub.text]);
  });

  it('sends headers that keep a browser from rendering the file', async () => {
    const submitted = await submitRawFile(String.raw`filename="Bildschirmfoto \"1\" (ü).png"`, fileStub.png);
    const { id } = await submitted.json<{ id: string }>();
    const [attachment] = await getAttachments(admin, id);

    const response = await downloadAttachment(admin, id, attachment.id);

    expect(response.status).toBe(200);
    expect(Object.fromEntries(response.headers)).toEqual({
      'content-type': 'image/png',
      'content-length': String(fileStub.png.byteLength),
      'content-disposition': `attachment; filename="Bildschirmfoto _1_ (_).png"; filename*=UTF-8''Bildschirmfoto%20%221%22%20%28%C3%BC%29.png`,
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, no-store',
      'content-security-policy': "default-src 'none'; sandbox",
      'server-timing': expect.any(String),
    });
  });

  it('downloads a script sent as text under a text name', async () => {
    const id = await submitFiles([newFile(fileStub.text, 'crash-log.txt.bat', 'text/plain')]);
    const [attachment] = await getAttachments(admin, id);

    const response = await downloadAttachment(admin, id, attachment.id);

    expect(attachment.fileName).toBe('crash-log.txt.bat.txt');
    expect(response.headers.get('content-disposition')).toBe(
      `attachment; filename="crash-log.txt.bat.txt"; filename*=UTF-8''crash-log.txt.bat.txt`,
    );
  });

  it('serves text as plain text', async () => {
    const id = await submitFiles([log()]);
    const [attachment] = await getAttachments(admin, id);

    const response = await downloadAttachment(admin, id, attachment.id);

    expect(response.headers.get('content-type')).toBe('text/plain');
    expect(await response.text()).toBe(new TextDecoder().decode(fileStub.text));
  });

  it.each([
    { title: 'a key without attachment.read', permissions: [Permission.FeedbackRead], status: 403 },
    { title: 'a key without feedback.read', permissions: [Permission.AttachmentRead], status: 403 },
    {
      title: 'a key with attachment.read',
      permissions: [Permission.FeedbackRead, Permission.AttachmentRead],
      status: 200,
    },
  ])('answers $status to $title', async ({ permissions, status }) => {
    const id = await submitFiles([png()]);
    const [attachment] = await getAttachments(admin, id);
    const { secret } = await newApiKey(admin, permissions);

    const response = await downloadAttachment(withKey(secret), id, attachment.id);

    expect(response.status).toBe(status);
  });

  it('lets a key with only feedback.read see the attachment list', async () => {
    const id = await submitFiles([png()]);
    const { secret } = await newApiKey(admin, [Permission.FeedbackRead]);

    const attachments = await getAttachments(withKey(secret), id);

    expect(attachments).toEqual([
      {
        id: expect.stringMatching(uuidV7),
        fileName: 'screenshot.png',
        contentType: 'image/png',
        size: fileStub.png.byteLength,
      },
    ]);
  });

  it('refuses a caller without credentials', async () => {
    const id = await submitFiles([png()]);
    const [attachment] = await getAttachments(admin, id);

    const response = await downloadAttachment(anonymous, id, attachment.id);

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ message: 'Unauthenticated' });
  });

  it('refuses an attachment through another report', async () => {
    const id = await submitFiles([png()]);
    const otherId = await submitFiles([log()]);
    const [attachment] = await getAttachments(admin, id);

    const response = await downloadAttachment(admin, otherId, attachment.id);

    await expectAttachmentNotFound(response);
  });

  it('refuses an attachment of a deleted report', async () => {
    const id = await submitFiles([png()]);
    const [attachment] = await getAttachments(admin, id);
    await deleteFeedback(admin, id);

    const response = await downloadAttachment(admin, id, attachment.id);

    await expectAttachmentNotFound(response);
  });

  it('answers not found when the object is missing', async () => {
    const id = await submitFiles([png()]);
    const [attachment] = await getAttachments(admin, id);
    await env.ATTACHMENTS.delete(`feedback/${id}/${attachment.id}`);

    const response = await downloadAttachment(admin, id, attachment.id);

    await expectAttachmentNotFound(response);
  });

  it('answers not found for an unknown report', async () => {
    const response = await downloadAttachment(
      admin,
      '019a4a1c-0000-7000-8000-000000000009',
      '019a4a1c-0000-7000-8000-00000000000a',
    );

    await expectAttachmentNotFound(response);
  });

  it('answers not found for an unknown attachment of a real report', async () => {
    const id = await submitFiles([png()]);

    const response = await downloadAttachment(admin, id, '019a4a1c-0000-7000-8000-00000000000a');

    await expectAttachmentNotFound(response);
  });

  it('lists the attachments of a report in upload order', async () => {
    const id = await submitFiles([png(), log()]);

    const response = await getFeedback(admin, id);

    expect(await response.json()).toMatchObject({
      attachments: [
        { id: expect.stringMatching(uuidV7), fileName: 'screenshot.png', contentType: 'image/png', size: 70 },
        { id: expect.stringMatching(uuidV7), fileName: 'app.log', contentType: 'text/plain', size: 91 },
      ],
    });
  });

  it('lists no attachments for a json report', async () => {
    const response = await submitJson(newSubmit());
    const { id } = await response.json<{ id: string }>();

    expect(await getAttachments(admin, id)).toEqual([]);
  });

  it('counts the attachments of each listed report', async () => {
    const withFiles = await submitFiles([png(), jpeg(), log()]);
    const withoutFiles = await submitFiles([]);

    const response = await searchFeedback(admin);

    const { items }: FeedbackSearchResponseDto = await response.json();
    expect(items.map(({ id, attachmentCount }) => [id, attachmentCount])).toEqual([
      [withoutFiles, 0],
      [withFiles, 3],
    ]);
  });
});
