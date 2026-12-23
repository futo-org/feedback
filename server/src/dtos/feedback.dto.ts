import {
  type FeedbackResponseDto,
  FeedbackOrder,
  type feedbackSearchQuerySchema,
  type FeedbackSummaryResponseDto,
} from '@futo-org/feedback-sdk';
import type { Selectable } from 'kysely';
import { z } from 'zod';
import type { FeedbackTable } from '../schema/tables/feedback.table.js';
import { decodeJsonToken, encodeJsonToken } from '../utils/json-token.js';
import { type Attachment, mapAttachment } from './attachment.dto.js';
import { type CommentContent, mapComment } from './comment.dto.js';

type Feedback = Selectable<FeedbackTable>;

export type FeedbackSummary = Omit<Feedback, 'deletedAt'>;

export type FeedbackSearch = z.infer<typeof feedbackSearchQuerySchema>;

export type FeedbackFilter = Omit<FeedbackSearch, 'order' | 'cursor' | 'limit'>;

export type FeedbackContent = {
  data: unknown;
  attachments: Attachment[];
  comments: CommentContent[];
};

const cursorSchema = z.strictObject({ order: z.enum(FeedbackOrder), seq: z.int() });

export type FeedbackCursor = z.infer<typeof cursorSchema>;

export const toCursor = (order: FeedbackOrder, { seq, updateSeq }: FeedbackSummary): FeedbackCursor => ({
  order,
  seq: order === FeedbackOrder.Newest ? seq : updateSeq,
});

export const encodeCursor = (cursor: FeedbackCursor) => encodeJsonToken(cursor);

export const decodeCursor = (text: string) => cursorSchema.safeParse(decodeJsonToken(text)).data;

type MapOptions = { canReadContact: boolean; canReadIp: boolean };

export const mapFeedbackSummary = (
  feedback: FeedbackSummary & { attachmentCount: number },
  options: MapOptions,
): FeedbackSummaryResponseDto => ({
  ...mapFeedbackBase(feedback, options),
  attachmentCount: feedback.attachmentCount,
});

export const mapFeedback = (
  feedback: FeedbackSummary,
  { data, attachments, comments }: FeedbackContent,
  options: MapOptions,
): FeedbackResponseDto => ({
  ...mapFeedbackBase(feedback, options),
  data,
  attachments: attachments.map((attachment) => mapAttachment(attachment)),
  comments: comments.map((comment) => mapComment(comment)),
});

const mapFeedbackBase = (feedback: FeedbackSummary, { canReadContact, canReadIp }: MapOptions) => ({
  id: feedback.id,
  project: feedback.project,
  kind: feedback.kind,
  category: feedback.category,
  title: feedback.title,
  description: feedback.description,
  appVersion: feedback.appVersion,
  platform: feedback.platform,
  contactEmail: canReadContact ? feedback.contactEmail : null,
  traceId: feedback.traceId,
  clientIp: canReadIp ? feedback.clientIp : null,
  status: feedback.status,
  closeReason: feedback.closeReason,
  closedAt: feedback.closedAt,
  isRead: feedback.readAt !== null,
  createdAt: feedback.createdAt,
  updatedAt: feedback.updatedAt,
});
