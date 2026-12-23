import { CommentAuthorType, type CommentResponseDto } from '@futo-org/feedback-sdk';
import type { Selectable } from 'kysely';
import { AuthType } from '../enum.js';
import type { CommentTable } from '../schema/tables/comment.table.js';
import type { AuthDto } from './auth.dto.js';

export type Comment = Selectable<CommentTable>;

export type CommentContent = Omit<Comment, 'feedbackId' | 'authorId'>;

export const mapComment = ({ id, authorType, authorName, body, createdAt }: CommentContent): CommentResponseDto => ({
  id,
  author: { type: authorType, name: authorName },
  body,
  createdAt,
});

export const toCommentAuthor = (auth: AuthDto): Pick<Comment, 'authorType' | 'authorId' | 'authorName'> => {
  if (auth.type === AuthType.ApiKey) {
    return { authorType: CommentAuthorType.ApiKey, authorId: auth.apiKey.id, authorName: auth.apiKey.name };
  }

  const { id, name, email } = auth.user;
  return { authorType: CommentAuthorType.Admin, authorId: id, authorName: name || email };
};
