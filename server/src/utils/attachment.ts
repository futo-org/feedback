import {
  type AttachmentCheck,
  AttachmentProblem,
  type AttachmentType,
  checkAttachmentBytes,
  Constants as Sdk,
  detectAttachmentType,
} from '@futo-org/feedback-sdk';
import { Constants } from '../constants.js';
import { HttpError } from '../errors.js';
import type { SubmitFile, SubmitFiles } from './body.js';

type ValidAttachment = { fileName: string; contentType: AttachmentType; bytes: Uint8Array };

const { Attachment } = Constants;

const problemMessages: Record<AttachmentProblem, string> = {
  [AttachmentProblem.Empty]: 'Expected a file that is not empty',
  [AttachmentProblem.TooLarge]: `Expected at most ${Sdk.Attachment.MaxBytes} bytes`,
  [AttachmentProblem.NotAllowed]: 'Expected a PNG, JPEG, WebP or plain text file',
};

export async function* readAttachments(files: SubmitFiles, declaredSize: number): AsyncGenerator<ValidAttachment> {
  const { MaxBytes, MaxCount, ErrorPath } = Sdk.Attachment;
  let buffer: Uint8Array | undefined;
  let count = 0;
  for await (const { name, chunks } of files) {
    if (count === MaxCount) {
      throw HttpError.validationFailed([{ path: ErrorPath, message: `Expected at most ${MaxCount} files` }]);
    }

    buffer ??= new Uint8Array(Math.min(declaredSize || MaxBytes, MaxBytes));
    const check = await readAttachment(buffer, chunks);
    if ('problem' in check) {
      throw HttpError.validationFailed([{ path: `${ErrorPath}.${count}`, message: problemMessages[check.problem] }]);
    }

    yield { fileName: toFileName(name, check.type), contentType: check.type, bytes: check.bytes };
    count++;
  }
}

export const toContentDisposition = (fileName: string) =>
  `${Attachment.Download.Disposition}; filename="${toAsciiFileName(fileName)}"; filename*=UTF-8''${encodeExtValue(fileName)}`;

const readAttachment = async (buffer: Uint8Array, chunks: SubmitFile['chunks']): Promise<AttachmentCheck> => {
  let size = 0;
  for await (const chunk of chunks) {
    if (size + chunk.byteLength > buffer.byteLength) {
      return { problem: AttachmentProblem.TooLarge };
    }

    buffer.set(chunk, size);
    const isHeadRead = size < Attachment.HeadBytes && size + chunk.byteLength >= Attachment.HeadBytes;
    size += chunk.byteLength;
    if (isHeadRead && !detectAttachmentType(buffer.subarray(0, Attachment.HeadBytes), { isPartial: true })) {
      return { problem: AttachmentProblem.NotAllowed };
    }
  }

  return checkAttachmentBytes(buffer.subarray(0, size));
};

const toFileName = (name: string, contentType: AttachmentType) => {
  const chars = [...getBaseName(name)].filter((char) => !Attachment.HiddenCharacter.test(char));
  const fileName = truncate(chars, Sdk.Attachment.FileNameMaxLength);
  const extension = Attachment.Extensions[contentType];
  if (Attachment.EmptyNames.has(fileName)) {
    return `${Attachment.FallbackFileName}${extension}`;
  }

  if (Attachment.AllowedExtensions[contentType].has(getExtension(fileName))) {
    return fileName;
  }

  return `${truncate([...fileName], Sdk.Attachment.FileNameMaxLength - extension.length)}${extension}`;
};

const truncate = (chars: string[], length: number) => chars.slice(0, length).join('').trim();

const getExtension = (fileName: string) => fileName.slice(fileName.lastIndexOf('.')).toLowerCase();

const getBaseName = (name: string) => {
  const chars = [...name];
  const start = chars.findLastIndex((char) => Attachment.PathSeparators.has(char)) + 1;
  return chars.slice(start).join('');
};

const toAsciiFileName = (fileName: string) =>
  fileName.replaceAll(Attachment.Download.UnquotableChars, () => Attachment.Download.AsciiFallbackChar);

const encodeExtValue = (value: string) =>
  encodeURIComponent(value).replaceAll(
    Attachment.Download.ExtValueReservedChars,
    (char) => `%${(char.codePointAt(0) ?? 0).toString(16).toUpperCase()}`,
  );
