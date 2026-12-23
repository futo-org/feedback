import { env } from 'cloudflare:workers';
import { submitBody } from './delivery.js';
import { newClientIp, newSubmit, request } from './helpers.js';
import type { Caller } from './triage.js';

export type Part = [name: string, value: string | File];

export const newParts = (body: unknown = newSubmit(), files: File[] = []): Part[] => [
  ['body', JSON.stringify(body)],
  ...files.map((file): Part => ['attachment', file]),
];

export const newForm = (parts: Part[]) => {
  const form = new FormData();
  for (const [name, value] of parts) {
    form.append(name, value);
  }

  return form;
};

export const submitForm = (parts: Part[], { ip = newClientIp() }: { ip?: string } = {}) =>
  submitBody({ headers: { 'CF-Connecting-IP': ip }, body: newForm(parts) });

export type RawPart = [parameters: string, content: string | Uint8Array];

export const rawHeaders = { 'content-type': 'multipart/form-data; boundary=raw-boundary' };

export const newRawForm = (parts: RawPart[]) => {
  const chunks = parts.flatMap(([parameters, content]) => [
    Buffer.from(`--raw-boundary\r\nContent-Disposition: form-data; ${parameters}\r\n\r\n`),
    Buffer.from(content),
    Buffer.from('\r\n'),
  ]);
  return Buffer.concat([...chunks, Buffer.from('--raw-boundary--\r\n')]);
};

export const newBodyStream = (bytes: Uint8Array, { failAt = Infinity }: { failAt?: number } = {}) => {
  const chunkBytes = 4096;
  const progress = { read: 0 };
  const body = new ReadableStream<Uint8Array>(
    {
      pull: (controller) => {
        if (progress.read >= failAt) {
          controller.error(new Error('Network connection lost.'));
          return;
        }

        if (progress.read >= bytes.byteLength) {
          controller.close();
          return;
        }

        const chunk = bytes.slice(progress.read, progress.read + chunkBytes);
        progress.read += chunk.byteLength;
        controller.enqueue(chunk);
      },
    },
    { highWaterMark: 0 },
  );
  return { body, progress };
};

export const submitRawFile = (fileNameParameter: string, bytes: Uint8Array, body: unknown = newSubmit()) =>
  submitBody({
    headers: rawHeaders,
    body: newRawForm([
      ['name="body"', JSON.stringify(body)],
      [`name="attachment"; ${fileNameParameter}`, bytes],
    ]),
  });

export const submitFiles = async (files: File[], body: unknown = newSubmit()) => {
  const response = await submitForm(newParts(body, files));
  const { id } = await response.json<{ id: string }>();
  return id;
};

export const downloadAttachment = (caller: Caller, feedbackId: string, attachmentId: string) =>
  request(`/v1/feedback/${feedbackId}/attachments/${attachmentId}`, { headers: caller });

export const listObjectKeys = async () => {
  const { objects } = await env.ATTACHMENTS.list();
  return objects.map(({ key }) => key);
};

export const getObjectJson = async (key: string) => {
  const object = await env.ATTACHMENTS.get(key);
  return object?.json();
};

export const countAttachments = async () => {
  const row = await env.DB.prepare('SELECT COUNT(*) AS count FROM attachment').first<{ count: number }>();
  return row?.count;
};

export const getAttachmentRows = async (feedbackId: string) => {
  const { results } = await env.DB.prepare('SELECT * FROM attachment WHERE feedback_id = ?1 ORDER BY id')
    .bind(feedbackId)
    .all<Record<string, unknown>>();
  return results;
};

export const resetAttachments = async () => {
  await env.DB.prepare('DELETE FROM attachment').run();
  const keys = await listObjectKeys();
  if (keys.length > 0) {
    await env.ATTACHMENTS.delete(keys);
  }
};
