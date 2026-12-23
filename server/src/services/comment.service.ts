import type { CommentCreateRequestDto, CommentResponseDto } from '@futo-org/feedback-sdk';
import { v7 } from 'uuid';
import type { AuthDto } from '../dtos/auth.dto.js';
import { mapComment, toCommentAuthor } from '../dtos/comment.dto.js';
import { HttpError } from '../errors.js';
import type { CommentRepository } from '../repositories/comment.repository.js';
import type { FeedbackRepository } from '../repositories/feedback.repository.js';

type Repositories = { commentRepository: CommentRepository; feedbackRepository: FeedbackRepository };

export class CommentService {
  constructor(private repositories: Repositories) {}

  async create(auth: AuthDto, feedbackId: string, { body }: CommentCreateRequestDto): Promise<CommentResponseDto> {
    const comment = {
      id: v7(),
      feedbackId,
      ...toCommentAuthor(auth),
      body,
      createdAt: new Date().toISOString(),
    };
    const created = await this.repositories.commentRepository.create(comment);
    if (!created) {
      const feedback = await this.repositories.feedbackRepository.get(feedbackId);
      throw feedback ? HttpError.tooManyComments() : HttpError.feedbackNotFound();
    }

    return mapComment(comment);
  }

  async delete(feedbackId: string, id: string) {
    const deleted = await this.repositories.commentRepository.delete(feedbackId, id);
    if (!deleted) {
      throw HttpError.commentNotFound();
    }
  }
}
