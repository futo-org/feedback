import {
  feedbackDeleteQuerySchema,
  feedbackSearchQuerySchema,
  feedbackUpdateRequestSchema,
} from '@futo-org/feedback-sdk';
import { json, status } from 'itty-router';
import { Constants } from '../constants.js';
import { idParamSchema } from '../dtos/param.dto.js';
import type { AdminRequest, AuthRequest } from '../middleware/auth.js';
import type { AppRequest } from '../router.js';
import { getBodyInput, parseBody } from '../utils/body.js';
import { getClientIp } from '../utils/client-ip.js';
import { validate } from '../utils/validation.js';

const { Status } = Constants.Http;

export const submitFeedback = async (request: AppRequest, _: Env, ctx: ExecutionContext) => {
  const submission = request.app.feedbackService.submit({
    clientIp: getClientIp(request.headers),
    ...getBodyInput(request),
  });
  ctx.waitUntil(Promise.allSettled([submission]));
  return json(await submission, { status: Status.Created });
};

export const searchFeedback = ({ app, auth, query }: AuthRequest) =>
  app.feedbackService.search(auth, validate(feedbackSearchQuerySchema, query));

export const getFeedback = ({ app, auth, params }: AuthRequest) =>
  app.feedbackService.get(auth, validate(idParamSchema, params).id);

export const updateFeedback = async (request: AuthRequest) => {
  const { id } = validate(idParamSchema, request.params);
  const dto = await parseBody(feedbackUpdateRequestSchema, request);
  return request.app.feedbackService.update(request.auth, id, dto);
};

export const deleteFeedback = async ({ app, params }: AdminRequest) => {
  await app.feedbackService.delete(validate(idParamSchema, params).id);
  return status(Status.NoContent);
};

export const deleteFeedbackByAddress = ({ app, query }: AdminRequest) =>
  app.feedbackService.deleteByAddress(validate(feedbackDeleteQuerySchema, query).clientIp);
