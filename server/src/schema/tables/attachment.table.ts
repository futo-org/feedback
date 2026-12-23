import type { AttachmentType } from '@futo-org/feedback-sdk';

export type AttachmentTable = {
  id: string;
  feedbackId: string;
  fileName: string;
  contentType: AttachmentType;
  size: number;
  createdAt: string;
};
