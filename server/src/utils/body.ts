import { hasInfiniteNumber, isContainer, isNestedDeeper, Constants as Sdk } from '@futo-org/feedback-sdk';
import type { z } from 'zod';
import { Constants } from '../constants.js';
import { HttpError } from '../errors.js';
import { type MultipartPart, parseMultipart } from './multipart.js';
import { validate } from './validation.js';

export type BodyInput = { declaredSize: number; contentType: string | null; body: ReadableStream<Uint8Array> | null };

type BodySource = { headers: Headers; body: BodyInput['body'] };

export type SubmitFile = { name: string; chunks: AsyncIterable<Uint8Array> };

export type SubmitFiles = AsyncIterable<SubmitFile> | SubmitFile[];

type SubmitBody = { json: Record<string, unknown>; files: SubmitFiles };

export const parseBody = async <T extends z.ZodType>(schema: T, source: BodySource) =>
  validate(schema, await readJsonObject(getBodyInput(source), Constants.Triage.MaxBodyBytes));

export const getBodyInput = ({ headers, body }: BodySource): BodyInput => ({
  declaredSize: Number(headers.get(Constants.Http.ContentLengthHeader)),
  contentType: headers.get(Constants.Http.ContentTypeHeader),
  body,
});

export const readSubmitBody = async (input: BodyInput): Promise<SubmitBody> => {
  if (!isMultipart(input.contentType)) {
    return { json: await readJsonObject(input, Constants.Submit.MaxBodyBytes), files: [] };
  }

  const parts = parseMultipart(readChunks(input, Constants.Submit.MaxMultipartBytes), input.contentType);
  return { json: requireJsonObject(await readBodyPart(parts)), files: readFileParts(parts) };
};

const readJsonObject = async (input: BodyInput, maxBytes: number) => requireJsonObject(await readText(input, maxBytes));

const isMultipart = (contentType: string | null): contentType is string =>
  contentType?.toLowerCase().startsWith(Constants.Submit.MultipartType) ?? false;

const readText = (input: BodyInput, maxBytes: number) => decode(readChunks(input, maxBytes));

const decode = async (chunks: AsyncIterable<Uint8Array>) => {
  const decoder = new TextDecoder();
  let text = '';
  for await (const chunk of chunks) {
    text += decoder.decode(chunk, { stream: true });
  }

  return text + decoder.decode();
};

const readChunks = ({ declaredSize, body }: BodyInput, maxBytes: number) => {
  if (declaredSize > maxBytes) {
    throw HttpError.payloadTooLarge();
  }

  return limitBytes(body ?? [], maxBytes);
};

async function* limitBytes(chunks: AsyncIterable<Uint8Array> | Uint8Array[], maxBytes: number) {
  let size = 0;
  for await (const chunk of chunks) {
    size += chunk.byteLength;
    if (size > maxBytes) {
      throw HttpError.payloadTooLarge();
    }

    yield chunk;
  }
}

const readBodyPart = async (parts: AsyncGenerator<MultipartPart, void>) => {
  const { value: part } = await parts.next();
  if (part?.name !== Sdk.Attachment.BodyField) {
    throw invalidPart(Sdk.Attachment.BodyField, 'Expected the body part first');
  }

  if (part.fileName !== null) {
    throw invalidPart(part.name, 'Expected text');
  }

  return decode(limitBytes(part.chunks, Constants.Submit.MaxBodyBytes));
};

async function* readFileParts(parts: AsyncIterable<MultipartPart>): AsyncGenerator<SubmitFile> {
  for await (const { name, fileName, chunks } of parts) {
    if (name === Sdk.Attachment.BodyField) {
      throw invalidPart(name, 'Expected one body part');
    }

    if (name !== Sdk.Attachment.FormField) {
      throw invalidPart(name, 'Unrecognized part');
    }

    if (fileName === null) {
      throw invalidPart(name, 'Expected a file');
    }

    yield { name: fileName, chunks };
  }
}

const invalidPart = (path: string, message: string) => HttpError.validationFailed([{ path, message }]);

const requireJsonObject = (text: string) => {
  const json = parseJsonObject(text);
  if (!json) {
    throw HttpError.invalidJson();
  }

  if (isNestedDeeper(json, Sdk.Json.MaxNesting)) {
    throw HttpError.jsonTooDeep();
  }

  if (hasInfiniteNumber(json)) {
    throw HttpError.jsonNumberOutOfRange();
  }

  return json;
};

const parseJsonObject = (text: string): Record<string, unknown> | undefined => {
  try {
    const value: unknown = JSON.parse(text);
    return isJsonObject(value) ? value : undefined;
  } catch {
    return undefined;
  }
};

const isJsonObject = (value: unknown): value is Record<string, unknown> => isContainer(value) && !Array.isArray(value);
