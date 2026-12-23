import { Constants } from './constants.js';
import { AttachmentProblem, AttachmentType } from './enum.js';

const { Signatures, NotPlainTextPrefixes, MaxBytes } = Constants.Attachment;

export type AttachmentResponseDto = { id: string; fileName: string; contentType: AttachmentType; size: number };

export type AttachmentCheck = { type: AttachmentType; bytes: Uint8Array } | { problem: AttachmentProblem };

type DetectOptions = { isPartial: boolean };

export const checkAttachment = async (file: Blob): Promise<AttachmentCheck> => {
  if (file.size > MaxBytes) {
    return { problem: AttachmentProblem.TooLarge };
  }

  return checkAttachmentBytes(new Uint8Array(await file.arrayBuffer()));
};

export const checkAttachmentBytes = (bytes: Uint8Array): AttachmentCheck => {
  if (bytes.length === 0) {
    return { problem: AttachmentProblem.Empty };
  }

  const type = detectAttachmentType(bytes);
  return type ? { type, bytes } : { problem: AttachmentProblem.NotAllowed };
};

export const detectAttachmentType = (
  bytes: Uint8Array,
  { isPartial = false }: Partial<DetectOptions> = {},
): AttachmentType | undefined => {
  if (startsWith(bytes, Signatures.Png)) {
    return AttachmentType.Png;
  }

  if (startsWith(bytes, Signatures.Jpeg)) {
    return AttachmentType.Jpeg;
  }

  if (startsWith(bytes, Signatures.Riff) && startsWith(bytes, Signatures.Webp, Signatures.WebpOffset)) {
    return AttachmentType.Webp;
  }

  if (isPlainText(bytes, { isPartial })) {
    return AttachmentType.Text;
  }
};

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) =>
  bytes.length >= offset + signature.length && signature.every((value, index) => bytes[offset + index] === value);

const isPlainText = (bytes: Uint8Array, options: DetectOptions) => {
  if (bytes.length === 0 || bytes.includes(Signatures.Nul)) {
    return false;
  }

  const text = decodeUtf8(bytes, options);
  if (text === undefined) {
    return false;
  }

  const start = text.trimStart().toLowerCase();
  return NotPlainTextPrefixes.every((prefix) => !start.startsWith(prefix));
};

const decodeUtf8 = (bytes: Uint8Array, { isPartial }: DetectOptions) => {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: isPartial });
  } catch {
    return undefined;
  }
};
