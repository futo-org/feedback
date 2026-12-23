import { z } from 'zod';
import { Constants } from './constants.js';
import type { CommentAuthorType } from './enum.js';

export const commentCreateRequestSchema = z.strictObject({
  body: z.string().trim().min(1).max(Constants.Comment.BodyMaxLength),
});

export type CommentCreateRequestDto = z.input<typeof commentCreateRequestSchema>;

export type CommentAuthorResponseDto = { type: CommentAuthorType; name: string };

export type CommentResponseDto = {
  id: string;
  author: CommentAuthorResponseDto;
  body: string;
  createdAt: string;
};
