import { commentCreateRequestSchema } from '@futo-org/feedback-sdk';
import { json, status } from 'itty-router';
import { Constants } from '../constants.js';
import { commentParamSchema, idParamSchema } from '../dtos/param.dto.js';
import type { AdminRequest, AuthRequest } from '../middleware/auth.js';
import { parseBody } from '../utils/body.js';
import { validate } from '../utils/validation.js';

const { Status } = Constants.Http;

export const createComment = async (request: AuthRequest) => {
  const { id } = validate(idParamSchema, request.params);
  const dto = await parseBody(commentCreateRequestSchema, request);
  return json(await request.app.commentService.create(request.auth, id, dto), { status: Status.Created });
};

export const deleteComment = async ({ app, params }: AdminRequest) => {
  const { id, commentId } = validate(commentParamSchema, params);
  await app.commentService.delete(id, commentId);
  return status(Status.NoContent);
};
