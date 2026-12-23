import { z } from 'zod';
import type { AttachmentResponseDto } from './attachment.js';
import type { CommentResponseDto } from './comment.js';
import { Constants } from './constants.js';
import { Category, CloseReason, FeedbackOrder, FeedbackStatus, type Platform } from './enum.js';

const { Feedback } = Constants;

export const clientIpSchema = z.union([z.ipv4(), z.ipv6()], { error: 'Expected an IPv4 or IPv6 address' });

export const feedbackSearchQuerySchema = z.strictObject({
  id: z.string().min(1).optional(),
  project: z.string().min(1).optional(),
  kind: z.string().min(1).optional(),
  category: z.enum(Category).optional(),
  status: z.enum(FeedbackStatus).optional(),
  closeReason: z.enum(CloseReason).optional(),
  clientIp: clientIpSchema.optional(),
  query: z
    .string()
    .trim()
    .min(1)
    .max(Feedback.QueryMaxLength)
    .refine((text) => countWords(text) <= Feedback.QueryMaxWords, `Expected at most ${Feedback.QueryMaxWords} words`)
    .optional(),
  order: z.enum(FeedbackOrder).default(FeedbackOrder.Newest),
  cursor: z.string().min(1).optional(),
  limit: z.coerce
    .number<string>()
    .pipe(z.int().min(1).max(Feedback.SearchLimitMax))
    .default(Feedback.SearchLimitDefault),
});

export type FeedbackSearchQueryDto = z.input<typeof feedbackSearchQuerySchema>;

export const feedbackDeleteQuerySchema = z.strictObject({ clientIp: clientIpSchema });

export type FeedbackDeleteQueryDto = z.input<typeof feedbackDeleteQuerySchema>;

export type FeedbackDeleteResponseDto = { deleted: number; hasMore: boolean };

export const feedbackUpdateRequestSchema = z.strictObject({
  status: z.enum(FeedbackStatus).optional(),
  closeReason: z.enum(CloseReason).optional(),
  isRead: z.boolean().optional(),
});

export type FeedbackUpdateRequestDto = z.input<typeof feedbackUpdateRequestSchema>;

type FeedbackBaseResponseDto = {
  id: string;
  project: string;
  kind: string | null;
  category: Category;
  title: string;
  description: string;
  appVersion: string | null;
  platform: Platform | null;
  contactEmail: string | null;
  traceId: string | null;
  clientIp: string | null;
  status: FeedbackStatus;
  closeReason: CloseReason | null;
  closedAt: string | null;
  isRead: boolean;
  createdAt: string;
  updatedAt: string;
};

export type FeedbackSummaryResponseDto = FeedbackBaseResponseDto & { attachmentCount: number };

export type FeedbackResponseDto = FeedbackBaseResponseDto & {
  data: unknown;
  attachments: AttachmentResponseDto[];
  comments: CommentResponseDto[];
};

export type FeedbackSearchResponseDto = {
  items: FeedbackSummaryResponseDto[];
  nextCursor: string | null;
  hasMore: boolean;
};

const countWords = (text: string) => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean).length;
