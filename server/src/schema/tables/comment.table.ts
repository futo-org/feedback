import type { CommentAuthorType } from '@futo-org/feedback-sdk';

export type CommentTable = {
  id: string;
  feedbackId: string;
  authorType: CommentAuthorType;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: string;
};
