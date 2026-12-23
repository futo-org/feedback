import { Constants as Sdk, Permission } from '@futo-org/feedback-sdk';
import { json, Router, type IRequest } from 'itty-router';
import { getApp, type App } from './app.js';
import { Constants } from './constants.js';
import { createApiKey, deleteApiKey, searchApiKeys, updateApiKey } from './controllers/api-key.controller.js';
import { downloadAttachment } from './controllers/attachment.controller.js';
import {
  finishLogin,
  getAuthStatus,
  logout,
  redirectToSignInFailure,
  startLogin,
} from './controllers/auth.controller.js';
import { createComment, deleteComment } from './controllers/comment.controller.js';
import { getConfig } from './controllers/config.controller.js';
import {
  deleteFeedback,
  deleteFeedbackByAddress,
  getFeedback,
  searchFeedback,
  submitFeedback,
  updateFeedback,
} from './controllers/feedback.controller.js';
import { searchProjects } from './controllers/project.controller.js';
import type { AuthDto } from './dtos/auth.dto.js';
import { HttpError } from './errors.js';
import {
  type AdminRequest,
  type AuthRequest,
  requireAdmin,
  requireNavigation,
  requireOwnOrigin,
  requirePermissions,
} from './middleware/auth.js';
import { allowOtherOrigins, answerPreflight } from './middleware/cors.js';
import { LoggingRepository } from './repositories/logging.repository.js';

export type AppRequest = IRequest & { app: App; logger: LoggingRepository; auth?: AuthDto };

const { Status } = Constants.Http;

const signInRoutes = new Set([Constants.OAuth.LoginPath, Constants.OAuth.CallbackPath]);

const withLogger = (request: AppRequest) => {
  request.logger = new LoggingRepository();
};

const withApp = (request: AppRequest, env: Env) => {
  request.app = getApp(env);
};

const handleError = (error: unknown, { route, logger }: AppRequest) => {
  if (signInRoutes.has(route)) {
    return redirectToSignInFailure(error, logger);
  }

  if (error instanceof HttpError) {
    return json(error.body, { status: error.status });
  }

  logger.error(error);
  return json({ message: 'Internal server error' }, { status: Status.InternalServerError });
};

export const router = Router<AppRequest, [Env, ExecutionContext]>({
  before: [withLogger, withApp],
  catch: handleError,
  finally: [json, allowOtherOrigins],
});

router
  .get('/health', () => ({ status: 'ok' }))
  .get('/v1/config', getConfig)
  .options(Sdk.Api.SubmitPath, answerPreflight)
  .post<AppRequest, [Env, ExecutionContext]>(Sdk.Api.SubmitPath, submitFeedback)
  .get<AppRequest, [Env, ExecutionContext]>(Constants.OAuth.LoginPath, requireNavigation, startLogin)
  .get<AppRequest, [Env, ExecutionContext]>(Constants.OAuth.CallbackPath, requireNavigation, finishLogin)
  .post('/v1/auth/logout', requireOwnOrigin, logout)
  .get<AdminRequest>('/v1/auth/status', requireAdmin, getAuthStatus)
  .get<AuthRequest>('/v1/projects', requirePermissions(Permission.FeedbackRead), searchProjects)
  .get<AuthRequest>('/v1/feedback', requirePermissions(Permission.FeedbackRead), searchFeedback)
  .get<AuthRequest>('/v1/feedback/:id', requirePermissions(Permission.FeedbackRead), getFeedback)
  .delete<AdminRequest>('/v1/feedback', requireAdmin, deleteFeedbackByAddress)
  .patch<AuthRequest>(
    '/v1/feedback/:id',
    requirePermissions(Permission.FeedbackRead, Permission.FeedbackUpdate),
    updateFeedback,
  )
  .delete<AdminRequest>('/v1/feedback/:id', requireAdmin, deleteFeedback)
  .get<AuthRequest>(
    '/v1/feedback/:id/attachments/:attachmentId',
    requirePermissions(Permission.FeedbackRead, Permission.AttachmentRead),
    downloadAttachment,
  )
  .post<AuthRequest>(
    '/v1/feedback/:id/comments',
    requirePermissions(Permission.FeedbackRead, Permission.CommentCreate),
    createComment,
  )
  .delete<AdminRequest>('/v1/feedback/:id/comments/:commentId', requireAdmin, deleteComment)
  .get<AdminRequest>('/v1/api-keys', requireAdmin, searchApiKeys)
  .post<AdminRequest>('/v1/api-keys', requireAdmin, createApiKey)
  .patch<AdminRequest>('/v1/api-keys/:id', requireAdmin, updateApiKey)
  .delete<AdminRequest>('/v1/api-keys/:id', requireAdmin, deleteApiKey)
  .all('*', () => json({ message: 'Not found' }, { status: Status.NotFound }));
