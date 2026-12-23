import type { Category, CloseReason, FeedbackStatus, Platform } from '@futo-org/feedback-sdk';
import type { Generated } from 'kysely';

export type FeedbackTable = {
  seq: Generated<number>;
  id: string;
  project: string;
  category: Category;
  title: string;
  description: string;
  appVersion: string | null;
  platform: Platform | null;
  contactEmail: string | null;
  traceId: string | null;
  clientIp: string | null;
  kind: string | null;
  status: FeedbackStatus;
  closeReason: CloseReason | null;
  closedAt: string | null;
  readAt: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  updateSeq: number;
};
