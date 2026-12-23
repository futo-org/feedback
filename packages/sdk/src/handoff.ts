import { z } from 'zod';
import { fromBase64Url, toBase64Url } from './base64.js';
import { Constants } from './constants.js';
import { HandoffError } from './enum.js';
import { fields, optional, refineDataRequiresKind } from './fields.js';
import { isContainer, isNestedDeeper } from './json.js';

const { Handoff, Json } = Constants;

export const handoffPayloadSchema = z
  .strictObject({
    version: z.literal(Handoff.Version),
    project: z.string().min(1),
    kind: optional(fields.kind),
    category: optional(fields.category),
    title: optional(fields.title),
    description: optional(fields.description),
    appVersion: optional(fields.appVersion),
    platform: optional(fields.platform),
    data: optional(fields.data),
  })
  .superRefine(refineDataRequiresKind);

export type HandoffPayloadDto = z.input<typeof handoffPayloadSchema>;

export type HandoffPayload = z.output<typeof handoffPayloadSchema>;

export type HandoffResult = { success: true; payload: HandoffPayload } | { success: false; error: HandoffError };

export const encodeHandoff = async (payload: HandoffPayloadDto) => {
  const bytes = await deflate(new TextEncoder().encode(JSON.stringify(payload)));
  return `${Handoff.Param}=${toBase64Url(bytes)}`;
};

export const decodeHandoff = async (fragment: string): Promise<HandoffResult> => {
  const encoded = new URLSearchParams(fragment.replace(/^#/, '')).get(Handoff.Param) ?? '';
  const bytes = fromBase64Url(encoded);
  if (!bytes) {
    return failure(HandoffError.NotBase64Url);
  }

  const inflated = await inflate(bytes);
  if (!inflated.success) {
    return failure(inflated.error);
  }

  const json = parseJson(inflated.text);
  if (json === undefined) {
    return failure(HandoffError.NotJson);
  }

  if (hasOtherVersion(json)) {
    return failure(HandoffError.UnknownVersion);
  }

  if (isNestedDeeper(json, Json.MaxNesting)) {
    return failure(HandoffError.WrongShape);
  }

  const parsed = handoffPayloadSchema.safeParse(json);
  return parsed.success ? { success: true, payload: parsed.data } : failure(HandoffError.WrongShape);
};

const failure = (error: HandoffError) => ({ success: false, error }) as const;

const hasOtherVersion = (json: unknown) => isContainer(json) && 'version' in json && json.version !== Handoff.Version;

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const deflate = async (bytes: Uint8Array<ArrayBuffer>) => {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
};

const inflate = async (bytes: Uint8Array<ArrayBuffer>) => {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  try {
    return await readLimited(stream, Handoff.MaxDecodedBytes);
  } catch {
    return failure(HandoffError.Damaged);
  }
};

const readLimited = async (stream: ReadableStream<Uint8Array>, limit: number) => {
  const decoder = new TextDecoder();
  const reader = stream.getReader();
  let size = 0;
  let text = '';
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    size += chunk.value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return failure(HandoffError.TooLarge);
    }

    text += decoder.decode(chunk.value, { stream: true });
  }

  return { success: true, text: text + decoder.decode() } as const;
};
