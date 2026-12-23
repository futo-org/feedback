import {
  type FeedbackDeleteResponseDto,
  type FeedbackOrder,
  type FeedbackResponseDto,
  type FeedbackSearchResponseDto,
  FeedbackStatus,
  Permission,
  submitRequestSchema,
  type SubmitResponseDto,
  toDefaultTitle,
  type FeedbackUpdateRequestDto,
} from '@futo-org/feedback-sdk';
import { v7 } from 'uuid';
import { Constants } from '../constants.js';
import type { AuthDto } from '../dtos/auth.dto.js';
import {
  decodeCursor,
  encodeCursor,
  type FeedbackContent,
  type FeedbackSearch,
  type FeedbackSummary,
  mapFeedback,
  mapFeedbackSummary,
  toCursor,
} from '../dtos/feedback.dto.js';
import type { IntakeMessage } from '../dtos/intake.dto.js';
import { Verification } from '../enum.js';
import { HttpError } from '../errors.js';
import type { Project } from '../projects.js';
import type { CommentRepository } from '../repositories/comment.repository.js';
import type { FeedbackRepository } from '../repositories/feedback.repository.js';
import type { LoggingRepository } from '../repositories/logging.repository.js';
import type { QueueRepository } from '../repositories/queue.repository.js';
import type { RateLimitRepository } from '../repositories/rate-limit.repository.js';
import type { StorageRepository, StoredObject } from '../repositories/storage.repository.js';
import type { TurnstileRepository } from '../repositories/turnstile.repository.js';
import { readAttachments } from '../utils/attachment.js';
import { type BodyInput, readSubmitBody, type SubmitFiles } from '../utils/body.js';
import { toClientKey } from '../utils/client-key.js';
import { toAttachmentKey, toDataKey } from '../utils/object-key.js';
import { recordEvent, toKnownTag } from '../utils/request-scope.js';
import { mapValidationErrors, validate } from '../utils/validation.js';

type SubmitInput = BodyInput & { clientIp: string | null };

type ValidFeedback = Omit<ReturnType<FeedbackService['requireValidRequest']>, 'turnstileToken'>;

type QueuedFeedback = ValidFeedback & Pick<IntakeMessage, 'id' | 'clientIp' | 'attachments'>;

type Upload = { files: SubmitFiles; declaredSize: number };

type Handling = Pick<FeedbackSummary, 'status' | 'closeReason' | 'closedAt'>;

type Repositories = {
  commentRepository: CommentRepository;
  feedbackRepository: FeedbackRepository;
  logger: LoggingRepository;
  queueRepository: QueueRepository;
  rateLimitRepository: RateLimitRepository;
  storageRepository: StorageRepository;
  turnstileRepository: TurnstileRepository;
};

export class FeedbackService {
  private projects: Map<string, Project>;

  constructor(
    projects: Project[],
    private repositories: Repositories,
  ) {
    this.projects = new Map(projects.map((project) => [project.id, project]));
  }

  async submit({ clientIp, ...input }: SubmitInput): Promise<SubmitResponseDto> {
    await this.requireWithinRateLimit(clientIp);
    const { json, files } = await readSubmitBody(input);
    const { turnstileToken, ...feedback } = this.requireValidRequest(json);
    await this.requireVerified(turnstileToken, clientIp);

    const id = v7();
    const attachments = await this.store(id, feedback, { files, declaredSize: input.declaredSize });
    await this.send({ id, clientIp, ...feedback, attachments });

    return { id };
  }

  async search(
    auth: AuthDto,
    { order, cursor: cursorText, limit, ...filter }: FeedbackSearch,
  ): Promise<FeedbackSearchResponseDto> {
    const options = getMapOptions(auth);
    if (filter.clientIp !== undefined && !options.canReadIp) {
      throw HttpError.forbidden();
    }

    const cursor = cursorText === undefined ? undefined : requireCursor(order, cursorText);
    const rows = await this.repositories.feedbackRepository.search({ filter, order, cursor, limit: limit + 1 });
    const items = rows.slice(0, limit);
    const last = items.at(-1);

    return {
      items: items.map((item) => mapFeedbackSummary(item, options)),
      nextCursor: last ? encodeCursor(toCursor(order, last)) : (cursorText ?? null),
      hasMore: rows.length > limit,
    };
  }

  async get(auth: AuthDto, id: string): Promise<FeedbackResponseDto> {
    const { feedback, content } = await this.requireWithContent(id);
    return mapFeedback(feedback, content, getMapOptions(auth));
  }

  async update(auth: AuthDto, id: string, request: FeedbackUpdateRequestDto): Promise<FeedbackResponseDto> {
    for (let attempt = 0; attempt < Constants.Triage.UpdateAttempts; attempt++) {
      const { feedback, content } = await this.requireWithContent(id);
      const updated = await this.applyUpdate(feedback, request);
      if (updated) {
        return mapFeedback(updated, content, getMapOptions(auth));
      }
    }

    throw HttpError.feedbackChanged();
  }

  async delete(id: string) {
    await this.requireFeedback(id);
    await this.repositories.feedbackRepository.delete([id], new Date().toISOString());
  }

  async deleteByAddress(clientIp: string): Promise<FeedbackDeleteResponseDto> {
    const { ReportsPerDelete } = Constants.Triage;
    const rows = await this.repositories.feedbackRepository.getOldestFrom(clientIp, ReportsPerDelete + 1);
    const ids = rows.slice(0, ReportsPerDelete).map(({ id }) => id);
    if (ids.length > 0) {
      await this.repositories.feedbackRepository.delete(ids, new Date().toISOString());
    }

    return { deleted: ids.length, hasMore: rows.length > ids.length };
  }

  private async store(id: string, { kind, data }: ValidFeedback, { files, declaredSize }: Upload) {
    const keys: string[] = [];
    const attachments: IntakeMessage['attachments'] = [];
    const put = async (object: StoredObject) => {
      keys.push(object.key);
      try {
        await this.repositories.storageRepository.put(object);
      } catch (error) {
        this.repositories.logger.error(error);
        throw HttpError.submitUnavailable();
      }
    };

    try {
      for await (const { bytes, ...file } of readAttachments(files, declaredSize)) {
        const attachmentId = v7();
        await put({ key: toAttachmentKey(id, attachmentId), body: bytes, contentType: file.contentType });
        attachments.push({ id: attachmentId, ...file, size: bytes.byteLength });
      }

      if (kind !== null) {
        await put({ key: toDataKey(id), body: JSON.stringify(data), contentType: Constants.Storage.JsonType });
      }
    } catch (error) {
      await this.discard(keys);
      throw error;
    }

    return attachments;
  }

  private async send({ data: _, ...feedback }: QueuedFeedback) {
    try {
      await this.repositories.queueRepository.send({
        version: Constants.Intake.MessageVersion,
        createdAt: new Date().toISOString(),
        ...feedback,
      });
    } catch (error) {
      this.repositories.logger.error(`Report ${feedback.id} may not be queued`, error);
      throw HttpError.submitUnavailable();
    }
  }

  private async discard(keys: string[]) {
    if (keys.length === 0) {
      return;
    }

    try {
      await this.repositories.storageRepository.delete(keys);
    } catch (error) {
      this.repositories.logger.error(error);
    }
  }

  private applyUpdate(feedback: FeedbackSummary, request: FeedbackUpdateRequestDto) {
    const now = new Date().toISOString();
    const handling = getHandling(feedback, request, now);
    const readChange = getReadChange(feedback, request, now);
    if (!isSameHandling(feedback, handling)) {
      return this.repositories.feedbackRepository.update(feedback, { ...handling, ...readChange, updatedAt: now });
    }

    return readChange ? this.repositories.feedbackRepository.updateReadAt(feedback, readChange.readAt) : feedback;
  }

  private async requireWithContent(id: string): Promise<{ feedback: FeedbackSummary; content: FeedbackContent }> {
    const [feedback, attachments, comments] = await Promise.all([
      this.requireFeedback(id),
      this.repositories.feedbackRepository.getAttachments(id),
      this.repositories.commentRepository.getAll(id),
    ]);
    const data = feedback.kind === null ? null : await this.getData(id);

    return { feedback, content: { attachments, comments, data } };
  }

  private async getData(id: string) {
    const key = toDataKey(id);
    const data = await this.repositories.storageRepository.getJson(key);
    if (data === undefined) {
      this.repositories.logger.error(`Missing object: ${key}`);
      return null;
    }

    return data;
  }

  private async requireFeedback(id: string) {
    const feedback = await this.repositories.feedbackRepository.get(id);
    if (!feedback) {
      throw HttpError.feedbackNotFound();
    }

    return feedback;
  }

  private async requireWithinRateLimit(clientIp: string | null) {
    const { success } = await this.repositories.rateLimitRepository.limit(toClientKey(clientIp));
    if (!success) {
      throw HttpError.tooManyRequests();
    }
  }

  private requireValidRequest(json: Record<string, unknown>) {
    const request = validate(submitRequestSchema, json);
    recordEvent({
      ...Constants.Telemetry.Metrics.Submit,
      tags: { feedback_project: toKnownTag(request.project, this.projects) },
      value: 1,
    });

    const project = this.projects.get(request.project);
    if (!project) {
      throw HttpError.unknownProject();
    }

    const kind = this.requireValidKind(project, request);
    const description = request.description ?? kind?.definition.describe?.(request.data) ?? '';

    return { ...request, title: request.title ?? toDefaultTitle(request), description };
  }

  private requireValidKind(project: Project, { kind: kindId, data }: { kind: string | null; data: unknown }) {
    if (kindId === null) {
      return null;
    }

    const kind = project.kinds.find(({ id }) => id === kindId);
    if (!kind) {
      throw HttpError.unknownKind();
    }

    const result = kind.definition.schema.safeParse(data);
    if (!result.success) {
      throw HttpError.validationFailed(mapValidationErrors(result.error, ['data']));
    }

    return kind;
  }

  private async requireVerified(token: string | null, remoteIp: string | null) {
    if (token === null) {
      return;
    }

    const verification = await this.repositories.turnstileRepository.verify({ token, remoteIp });
    if (verification === Verification.Rejected) {
      throw HttpError.verificationFailed();
    }

    if (verification === Verification.Unavailable) {
      throw HttpError.verificationUnavailable();
    }
  }
}

const getMapOptions = ({ permissions }: AuthDto) => ({
  canReadContact: permissions.includes(Permission.ContactRead),
  canReadIp: permissions.includes(Permission.IpRead),
});

const requireCursor = (order: FeedbackOrder, text: string) => {
  const cursor = decodeCursor(text);
  if (cursor?.order !== order) {
    throw HttpError.validationFailed([{ path: 'cursor', message: 'Invalid cursor' }]);
  }

  return cursor;
};

const getReadChange = ({ readAt }: FeedbackSummary, { isRead }: FeedbackUpdateRequestDto, now: string) => {
  const isChanged = isRead !== undefined && isRead !== (readAt !== null);
  return isChanged ? { readAt: isRead ? now : null } : undefined;
};

const getHandling = (current: Handling, request: FeedbackUpdateRequestDto, now: string): Handling => {
  const { status = current.status } = request;
  if (status === FeedbackStatus.Open) {
    requireNoCloseReason(request);
    return { status, closeReason: null, closedAt: null };
  }

  const closeReason = request.closeReason ?? current.closeReason;
  if (closeReason === null) {
    throw HttpError.validationFailed([{ path: 'closeReason', message: 'Expected a reason to close' }]);
  }

  return { status, closeReason, closedAt: current.closedAt ?? now };
};

const requireNoCloseReason = ({ closeReason }: FeedbackUpdateRequestDto) => {
  if (closeReason !== undefined) {
    throw HttpError.validationFailed([{ path: 'closeReason', message: 'Expected status to be closed' }]);
  }
};

const isSameHandling = (current: Handling, next: Handling) =>
  current.status === next.status && current.closeReason === next.closeReason;
