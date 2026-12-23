import type { ApiKeyTable } from './tables/api-key.table.js';
import type { AttachmentTable } from './tables/attachment.table.js';
import type { CommentTable } from './tables/comment.table.js';
import type { FeedbackSearchTable } from './tables/feedback-search.table.js';
import type { FeedbackTable } from './tables/feedback.table.js';
import type { SessionTable } from './tables/session.table.js';

export type DB = {
  apiKey: ApiKeyTable;
  attachment: AttachmentTable;
  comment: CommentTable;
  feedback: FeedbackTable;
  feedbackSearch: FeedbackSearchTable;
  session: SessionTable;
};
