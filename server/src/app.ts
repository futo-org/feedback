import { kindDefinitions } from '@futo-org/feedback-sdk';
import registry from '../../projects.json' with { type: 'json' };
import { newDatabase } from './database.js';
import { parseEnv } from './env.js';
import { loadProjects } from './projects.js';
import { ApiKeyRepository } from './repositories/api-key.repository.js';
import { CommentRepository } from './repositories/comment.repository.js';
import { CryptoRepository } from './repositories/crypto.repository.js';
import { DatabaseRepository } from './repositories/database.repository.js';
import { FeedbackRepository } from './repositories/feedback.repository.js';
import { LoggingRepository } from './repositories/logging.repository.js';
import { OAuthRepository } from './repositories/oauth.repository.js';
import { QueueRepository } from './repositories/queue.repository.js';
import { RateLimitRepository } from './repositories/rate-limit.repository.js';
import { SessionRepository } from './repositories/session.repository.js';
import { StorageRepository } from './repositories/storage.repository.js';
import { TurnstileRepository } from './repositories/turnstile.repository.js';
import { ApiKeyService } from './services/api-key.service.js';
import { AttachmentService } from './services/attachment.service.js';
import { AuthService } from './services/auth.service.js';
import { CommentService } from './services/comment.service.js';
import { ConfigService } from './services/config.service.js';
import { FeedbackService } from './services/feedback.service.js';
import { HealthService } from './services/health.service.js';
import { IntakeService } from './services/intake.service.js';
import { ProjectService } from './services/project.service.js';
import { RetentionService } from './services/retention.service.js';
import { timeRepository } from './utils/request-scope.js';

export type App = ReturnType<typeof createApp>;

const apps = new WeakMap<Env, App>();

export const getApp = (env: Env): App => {
  const cached = apps.get(env);
  if (cached) {
    return cached;
  }

  const app = createApp(env);
  apps.set(env, app);
  return app;
};

const createApp = (env: Env) => {
  const { deadLetterQueue, turnstile, oidc } = parseEnv(env);
  const projects = loadProjects(registry, kindDefinitions);
  const db = newDatabase(env.DB);
  const logger = new LoggingRepository();
  const apiKeyRepository = timeRepository('api_key', new ApiKeyRepository(db));
  const commentRepository = timeRepository('comment', new CommentRepository(db));
  const cryptoRepository = new CryptoRepository();
  const feedbackRepository = timeRepository('feedback', new FeedbackRepository(db));
  const oauthRepository = timeRepository('oauth', new OAuthRepository(oidc, logger));
  const queueRepository = timeRepository('queue', new QueueRepository(env.INTAKE_QUEUE));
  const sessionRepository = timeRepository('session', new SessionRepository(db));
  const storageRepository = timeRepository('storage', new StorageRepository(env.ATTACHMENTS));

  return {
    deadLetterQueue,
    logger,
    apiKeyService: new ApiKeyService({ apiKeyRepository, cryptoRepository }),
    attachmentService: new AttachmentService({ feedbackRepository, storageRepository }),
    authService: new AuthService({
      apiKeyRateLimitRepository: timeRepository('rate_limit', new RateLimitRepository(env.API_KEY_RATE_LIMITER)),
      apiKeyRepository,
      cryptoRepository,
      oauthRepository,
      sessionRepository,
      signInRateLimitRepository: timeRepository('rate_limit', new RateLimitRepository(env.SIGN_IN_RATE_LIMITER)),
    }),
    commentService: new CommentService({ commentRepository, feedbackRepository }),
    configService: new ConfigService({ projects, turnstileSiteKey: turnstile.siteKey }),
    feedbackService: new FeedbackService(projects, {
      commentRepository,
      feedbackRepository,
      logger,
      queueRepository,
      rateLimitRepository: timeRepository('rate_limit', new RateLimitRepository(env.SUBMIT_RATE_LIMITER)),
      storageRepository,
      turnstileRepository: timeRepository('turnstile', new TurnstileRepository(turnstile.secretKey, logger)),
    }),
    healthService: new HealthService({
      databaseRepository: timeRepository('database', new DatabaseRepository(env.DB)),
      logger,
      oauthRepository,
      queueRepository,
      storageRepository,
    }),
    intakeService: new IntakeService({ feedbackRepository, logger, storageRepository }),
    projectService: new ProjectService(projects, { feedbackRepository }),
    retentionService: new RetentionService({ feedbackRepository, sessionRepository, storageRepository }),
  };
};
