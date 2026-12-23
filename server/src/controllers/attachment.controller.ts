import { mapAttachmentHeaders } from '../dtos/attachment.dto.js';
import { attachmentParamSchema } from '../dtos/param.dto.js';
import type { AuthRequest } from '../middleware/auth.js';
import { validate } from '../utils/validation.js';

export const downloadAttachment = async ({ app, params }: AuthRequest) => {
  const { id, attachmentId } = validate(attachmentParamSchema, params);
  const download = await app.attachmentService.download(id, attachmentId);
  return new Response(download.body, { headers: mapAttachmentHeaders(download) });
};
