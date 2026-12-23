import type {
  ApiKeyCreateRequestDto,
  ApiKeyCreateResponseDto,
  ApiKeyResponseDto,
  ApiKeySearchQueryDto,
  ApiKeyUpdateRequestDto,
} from './api-key.js';
import type { AuthStatusResponseDto } from './auth.js';
import type { CommentCreateRequestDto, CommentResponseDto } from './comment.js';
import type { ConfigResponseDto } from './config.js';
import { Constants } from './constants.js';
import { errorBodySchema, type FeedbackErrorBody } from './error.js';
import type {
  FeedbackDeleteQueryDto,
  FeedbackDeleteResponseDto,
  FeedbackResponseDto,
  FeedbackSearchQueryDto,
  FeedbackSearchResponseDto,
  FeedbackUpdateRequestDto,
} from './feedback.js';
import type { ProjectSearchQueryDto, ProjectSummaryResponseDto } from './project.js';
import type { SubmitRequestDto, SubmitResponseDto } from './submit.js';

export type FeedbackClientOptions = { baseUrl?: string; fetch?: typeof fetch };

export type RequestOptions = { signal?: AbortSignal };

export type SubmitOptions = RequestOptions & { attachments?: File[] };

export class FeedbackHttpError extends Error {
  constructor(
    readonly status: number,
    readonly body: FeedbackErrorBody | null,
  ) {
    super(body?.message ?? `Request failed with status ${status}`);
  }
}

export class FeedbackNetworkError extends Error {
  constructor(cause: unknown) {
    super('Feedback service unreachable', { cause });
  }
}

export const createFeedbackClient = ({
  baseUrl = '',
  fetch = (...args) => globalThis.fetch(...args),
}: FeedbackClientOptions = {}) => {
  const request = async <T>(path: string, init: RequestInit): Promise<T> => {
    const response = await send(`${baseUrl}${path}`, init);
    if (!response.ok) {
      throw new FeedbackHttpError(response.status, await readErrorBody(response));
    }

    const text = await response.text();
    return (text === '' ? undefined : JSON.parse(text)) as T;
  };

  const sendJson = <T>(method: string, path: string, dto: unknown, { signal }: RequestOptions = {}) =>
    request<T>(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(dto), signal });

  const send = async (url: string, init: RequestInit) => {
    try {
      return await fetch(url, init);
    } catch (error) {
      if (init.signal?.aborted) {
        throw error;
      }

      throw new FeedbackNetworkError(error);
    }
  };

  return {
    getConfig: ({ signal }: RequestOptions = {}) => request<ConfigResponseDto>(Constants.Api.ConfigPath, { signal }),
    submitFeedback: (dto: SubmitRequestDto, { signal, attachments = [] }: SubmitOptions = {}) =>
      request<SubmitResponseDto>(Constants.Api.SubmitPath, {
        method: 'POST',
        ...toSubmitBody(dto, attachments),
        signal,
      }),
    getAuthStatus: ({ signal }: RequestOptions = {}) =>
      request<AuthStatusResponseDto>(Constants.Api.AuthStatusPath, { signal }),
    logout: ({ signal }: RequestOptions = {}) => request<void>(Constants.Api.LogoutPath, { method: 'POST', signal }),
    searchProjects: (query: ProjectSearchQueryDto, { signal }: RequestOptions = {}) =>
      request<ProjectSummaryResponseDto[]>(`${Constants.Api.ProjectsPath}${toQueryString(query)}`, { signal }),
    searchFeedback: (query: FeedbackSearchQueryDto, { signal }: RequestOptions = {}) =>
      request<FeedbackSearchResponseDto>(`${Constants.Api.FeedbackPath}${toQueryString(query)}`, { signal }),
    getFeedback: (id: string, { signal }: RequestOptions = {}) =>
      request<FeedbackResponseDto>(feedbackPath(id), { signal }),
    updateFeedback: (id: string, dto: FeedbackUpdateRequestDto, options?: RequestOptions) =>
      sendJson<FeedbackResponseDto>('PATCH', feedbackPath(id), dto, options),
    deleteFeedback: (id: string, { signal }: RequestOptions = {}) =>
      request<void>(feedbackPath(id), { method: 'DELETE', signal }),
    deleteFeedbackByAddress: (query: FeedbackDeleteQueryDto, { signal }: RequestOptions = {}) =>
      request<FeedbackDeleteResponseDto>(`${Constants.Api.FeedbackPath}${toQueryString(query)}`, {
        method: 'DELETE',
        signal,
      }),
    getAttachmentUrl: (feedbackId: string, attachmentId: string) =>
      `${baseUrl}${feedbackPath(feedbackId)}/${Constants.Api.AttachmentsSegment}/${encodeURIComponent(attachmentId)}`,
    createComment: (feedbackId: string, dto: CommentCreateRequestDto, options?: RequestOptions) =>
      sendJson<CommentResponseDto>('POST', commentsPath(feedbackId), dto, options),
    deleteComment: (feedbackId: string, commentId: string, { signal }: RequestOptions = {}) =>
      request<void>(`${commentsPath(feedbackId)}/${encodeURIComponent(commentId)}`, { method: 'DELETE', signal }),
    searchApiKeys: (query: ApiKeySearchQueryDto, { signal }: RequestOptions = {}) =>
      request<ApiKeyResponseDto[]>(`${Constants.Api.ApiKeysPath}${toQueryString(query)}`, { signal }),
    createApiKey: (dto: ApiKeyCreateRequestDto, options?: RequestOptions) =>
      sendJson<ApiKeyCreateResponseDto>('POST', Constants.Api.ApiKeysPath, dto, options),
    updateApiKey: (id: string, dto: ApiKeyUpdateRequestDto, options?: RequestOptions) =>
      sendJson<ApiKeyResponseDto>('PATCH', apiKeyPath(id), dto, options),
    deleteApiKey: (id: string, { signal }: RequestOptions = {}) =>
      request<void>(apiKeyPath(id), { method: 'DELETE', signal }),
  };
};

export type FeedbackClient = ReturnType<typeof createFeedbackClient>;

const feedbackPath = (id: string) => `${Constants.Api.FeedbackPath}/${encodeURIComponent(id)}`;

const commentsPath = (feedbackId: string) => `${feedbackPath(feedbackId)}/${Constants.Api.CommentsSegment}`;

const apiKeyPath = (id: string) => `${Constants.Api.ApiKeysPath}/${encodeURIComponent(id)}`;

const toQueryString = (query: Record<string, string | number | undefined>) => {
  const entries = Object.entries(query).flatMap(([key, value]) => (value === undefined ? [] : [[key, String(value)]]));
  const search = new URLSearchParams(entries).toString();
  return search ? `?${search}` : '';
};

const toSubmitBody = (dto: SubmitRequestDto, attachments: File[]): RequestInit => {
  if (attachments.length === 0) {
    return { headers: { 'content-type': 'application/json' }, body: JSON.stringify(dto) };
  }

  const form = new FormData();
  form.append(Constants.Attachment.BodyField, JSON.stringify(dto));
  for (const file of attachments) {
    form.append(Constants.Attachment.FormField, file);
  }

  return { body: form };
};

const readErrorBody = async (response: Response): Promise<FeedbackErrorBody | null> => {
  const text = await response.text();
  try {
    const result = errorBodySchema.safeParse(JSON.parse(text));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
};
