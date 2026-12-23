import { CommentAuthorType } from '@futo-org/feedback-sdk';
import type { Kysely } from 'kysely';
import { Constants } from '../constants.js';
import type { Comment } from '../dtos/comment.dto.js';
import type { DB } from '../schema/index.js';

export class CommentRepository {
  constructor(private db: Kysely<DB>) {}

  async create(comment: Comment) {
    const created = await this.db
      .insertInto('comment')
      .columns(['id', 'feedbackId', 'authorType', 'authorId', 'authorName', 'body', 'createdAt'])
      .expression((eb) =>
        eb
          .selectFrom('feedback')
          .select([
            eb.val(comment.id).as('id'),
            'feedback.id as feedbackId',
            eb.val(comment.authorType).as('authorType'),
            eb.val(comment.authorId).as('authorId'),
            eb.val(comment.authorName).as('authorName'),
            eb.val(comment.body).as('body'),
            eb.val(comment.createdAt).as('createdAt'),
          ])
          .where('feedback.id', '=', comment.feedbackId)
          .where('feedback.deletedAt', 'is', null)
          .$if(comment.authorType === CommentAuthorType.ApiKey, (qb) =>
            qb.where(
              (eb) =>
                eb
                  .selectFrom('comment')
                  .select(({ fn }) => fn.countAll<number>().as('count'))
                  .where('comment.feedbackId', '=', comment.feedbackId)
                  .where('comment.authorType', '=', CommentAuthorType.ApiKey),
              '<',
              Constants.Comment.MaxFromApiKeys,
            ),
          ),
      )
      .returning('id')
      .executeTakeFirst();
    return created !== undefined;
  }

  getAll(feedbackId: string) {
    return this.db
      .selectFrom('comment')
      .select(['id', 'authorType', 'authorName', 'body', 'createdAt'])
      .where('feedbackId', '=', feedbackId)
      .orderBy('id', 'asc')
      .execute();
  }

  async delete(feedbackId: string, id: string) {
    const { numDeletedRows } = await this.db
      .deleteFrom('comment')
      .where('id', '=', id)
      .where('feedbackId', '=', feedbackId)
      .where(({ exists, selectFrom }) =>
        exists(
          selectFrom('feedback')
            .select('feedback.id')
            .where('feedback.id', '=', feedbackId)
            .where('feedback.deletedAt', 'is', null),
        ),
      )
      .executeTakeFirst();
    return numDeletedRows > 0n;
  }
}
