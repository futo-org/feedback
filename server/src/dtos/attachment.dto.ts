import type { AttachmentResponseDto } from '@futo-org/feedback-sdk';
import type { Selectable } from 'kysely';
import { Constants } from '../constants.js';
import type { AttachmentTable } from '../schema/tables/attachment.table.js';
import { toContentDisposition } from '../utils/attachment.js';

export type Attachment = Pick<Selectable<AttachmentTable>, 'id' | 'fileName' | 'contentType' | 'size'>;

export type AttachmentDownload = Attachment & { body: ReadableStream; size: number };

const { Http } = Constants;
const { Download } = Constants.Attachment;

export const mapAttachment = ({ id, fileName, contentType, size }: Attachment): AttachmentResponseDto => ({
  id,
  fileName,
  contentType,
  size,
});

export const mapAttachmentHeaders = ({ fileName, contentType, size }: AttachmentDownload) => ({
  [Http.ContentTypeHeader]: contentType,
  [Http.ContentLengthHeader]: String(size),
  [Http.ContentDispositionHeader]: toContentDisposition(fileName),
  [Http.ContentTypeOptionsHeader]: Download.Nosniff,
  [Http.CacheControlHeader]: Download.CacheControl,
  [Http.ContentSecurityPolicyHeader]: Download.ContentSecurityPolicy,
});
