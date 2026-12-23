import { describe, expect, it, vi } from 'vitest';
import { createFeedbackClient, type FeedbackClient, FeedbackHttpError, FeedbackNetworkError } from './client.js';
import { Category, CloseReason, CommentAuthorType, FeedbackStatus, Permission, UserRole } from './enum.js';
import { fileStub, newFile } from './test/stubs.js';

const newFetch = (response: () => Response) => vi.fn<typeof fetch>(async () => response());

const jsonResponse = (status: number, body: unknown) => Response.json(body, { status });

const newSubmit = () => ({
  project: 'immich',
  category: Category.Bug,
  title: 'Upload fails',
  description: 'The upload button does nothing.',
  turnstileToken: 'token',
});

describe(createFeedbackClient.name, () => {
  describe('getConfig', () => {
    it('reads the config from the base url', async () => {
      const config = {
        projects: [
          {
            id: 'immich',
            name: 'Immich',
            policyUrl: 'https://immich.app/privacy-policy',
            repository: 'immich-app/immich',
            kinds: [],
          },
        ],
        turnstileSiteKey: 'site-key',
      };
      const fetch = newFetch(() => jsonResponse(200, config));
      const sut = createFeedbackClient({ baseUrl: 'https://feedback.futo.tech', fetch });

      const result = await sut.getConfig();

      expect(result).toEqual(config);
      expect(fetch).toHaveBeenCalledWith('https://feedback.futo.tech/v1/config', expect.objectContaining({}));
    });
  });

  describe('submitFeedback', () => {
    it('posts the report as json and returns the new id', async () => {
      const fetch = newFetch(() => jsonResponse(201, { id: 'feedback-1' }));
      const sut = createFeedbackClient({ fetch });

      const result = await sut.submitFeedback(newSubmit());

      expect(result).toEqual({ id: 'feedback-1' });
      const [url, init] = fetch.mock.calls[0];
      expect(url).toBe('/v1/submit');
      expect(init?.method).toBe('POST');
      expect(new Headers(init?.headers).get('content-type')).toBe('application/json');
      expect(JSON.parse(String(init?.body))).toEqual(newSubmit());
    });

    it('posts json when the attachment list is empty', async () => {
      const fetch = newFetch(() => jsonResponse(201, { id: 'feedback-1' }));
      const sut = createFeedbackClient({ fetch });

      await sut.submitFeedback(newSubmit(), { attachments: [] });

      const [, init] = fetch.mock.calls[0];
      expect(new Headers(init?.headers).get('content-type')).toBe('application/json');
      expect(JSON.parse(String(init?.body))).toEqual(newSubmit());
    });

    it('posts the report and its attachments as multipart form data', async () => {
      const fetch = newFetch(() => jsonResponse(201, { id: 'feedback-1' }));
      const sut = createFeedbackClient({ fetch });
      const screenshot = newFile(fileStub.png, 'screenshot.png', 'image/png');
      const log = newFile(fileStub.text, 'app.log');

      const result = await sut.submitFeedback(newSubmit(), { attachments: [screenshot, log] });

      expect(result).toEqual({ id: 'feedback-1' });
      const [url, init] = fetch.mock.calls[0];
      expect(url).toBe('/v1/submit');
      expect(init?.method).toBe('POST');
      expect(new Headers(init?.headers).has('content-type')).toBe(false);
      const form = init?.body as FormData;
      const keys = Array.from(form.keys());
      expect(keys).toEqual(['body', 'attachment', 'attachment']);
      const body = String(form.get('body'));
      expect(JSON.parse(body)).toEqual(newSubmit());
      const files = form.getAll('attachment') as File[];
      expect(files.map(({ name }) => name)).toEqual(['screenshot.png', 'app.log']);
      expect(new Uint8Array(await files[0].arrayBuffer())).toEqual(fileStub.png);
    });

    it('throws the status and validation errors of a rejected report', async () => {
      const body = { message: 'Validation failed', errors: [{ path: 'title', message: 'Too short' }] };
      const sut = createFeedbackClient({ fetch: newFetch(() => jsonResponse(400, body)) });

      const promise = sut.submitFeedback(newSubmit());

      await expect(promise).rejects.toBeInstanceOf(FeedbackHttpError);
      await expect(promise).rejects.toMatchObject({ status: 400, body });
    });

    it('throws the status without a body for a response that is not json', async () => {
      const sut = createFeedbackClient({
        fetch: newFetch(() => new Response('<h1>Bad gateway</h1>', { status: 502 })),
      });

      const promise = sut.submitFeedback(newSubmit());

      await expect(promise).rejects.toBeInstanceOf(FeedbackHttpError);
      await expect(promise).rejects.toMatchObject({ status: 502, body: null });
    });

    it('throws a network error when the service cannot be reached', async () => {
      const cause = new TypeError('Failed to fetch');
      const sut = createFeedbackClient({
        fetch: vi.fn<typeof fetch>(async () => {
          throw cause;
        }),
      });

      const promise = sut.submitFeedback(newSubmit());

      await expect(promise).rejects.toBeInstanceOf(FeedbackNetworkError);
      await expect(promise).rejects.toMatchObject({ cause });
    });
  });

  describe('getAttachmentUrl', () => {
    it('builds the download url from the base url and both ids', () => {
      const sut = createFeedbackClient({ baseUrl: 'https://feedback.test' });

      const url = sut.getAttachmentUrl('id/1', 'file 2');

      expect(url).toBe('https://feedback.test/v1/feedback/id%2F1/attachments/file%202');
    });
  });
});

const feedbackStub = {
  id: '019b2a3c-0000-7000-8000-000000000001',
  project: 'immich',
  kind: null,
  category: Category.Bug,
  title: 'Upload fails',
  description: 'The upload button does nothing.',
  appVersion: null,
  platform: null,
  contactEmail: null,
  traceId: null,
  clientIp: null,
  status: FeedbackStatus.Open,
  closeReason: null,
  closedAt: null,
  isRead: false,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

const projectSummaryStub = { id: 'immich', name: 'Immich', openCount: 12, hasMoreOpen: false };

const commentStub = {
  id: 'comment-1',
  author: { type: CommentAuthorType.Admin, name: 'Avery Admin' },
  body: 'Looking.',
  createdAt: '2026-12-19T10:00:00.000Z',
};

const apiKeyStub = {
  id: '019b2a3c-0000-7000-8000-000000000002',
  name: 'Triage bot',
  permissions: [Permission.FeedbackRead],
  createdAt: '2026-12-01T10:00:00.000Z',
  createdBy: { id: 'staff-1', name: 'Avery Admin' },
};

const requestOf = (fetch: ReturnType<typeof newFetch>) => {
  const [url, init] = fetch.mock.calls[0];
  return {
    url,
    method: init?.method ?? 'GET',
    contentType: new Headers(init?.headers).get('content-type'),
    body: init?.body === undefined ? undefined : JSON.parse(String(init.body)),
  };
};

describe('admin methods', () => {
  const methods = [
    {
      name: 'getAuthStatus',
      call: (sut: FeedbackClient) => sut.getAuthStatus(),
      status: 200,
      response: { user: { id: 'staff-1', name: 'Avery Admin', email: 'admin@futo.org' }, role: UserRole.Admin },
      request: { url: '/v1/auth/status', method: 'GET', contentType: null, body: undefined },
    },
    {
      name: 'logout',
      call: (sut: FeedbackClient) => sut.logout(),
      status: 200,
      body: null,
      response: undefined,
      request: { url: '/v1/auth/logout', method: 'POST', contentType: null, body: undefined },
    },
    {
      name: 'searchProjects',
      call: (sut: FeedbackClient) => sut.searchProjects({}),
      status: 200,
      response: [projectSummaryStub],
      request: { url: '/v1/projects', method: 'GET', contentType: null, body: undefined },
    },
    {
      name: 'searchProjects by id',
      call: (sut: FeedbackClient) => sut.searchProjects({ id: 'id/1' }),
      status: 200,
      response: [projectSummaryStub],
      request: { url: '/v1/projects?id=id%2F1', method: 'GET', contentType: null, body: undefined },
    },
    {
      name: 'searchFeedback',
      call: (sut: FeedbackClient) =>
        sut.searchFeedback({ status: FeedbackStatus.Open, query: 'upload fails', cursor: 'abc', project: undefined }),
      status: 200,
      response: { items: [feedbackStub], nextCursor: 'def', hasMore: true },
      request: {
        url: '/v1/feedback?status=open&query=upload+fails&cursor=abc',
        method: 'GET',
        contentType: null,
        body: undefined,
      },
    },
    {
      name: 'getFeedback',
      call: (sut: FeedbackClient) => sut.getFeedback('id/1'),
      status: 200,
      response: { ...feedbackStub, data: null },
      request: { url: '/v1/feedback/id%2F1', method: 'GET', contentType: null, body: undefined },
    },
    {
      name: 'updateFeedback',
      call: (sut: FeedbackClient) =>
        sut.updateFeedback(feedbackStub.id, {
          status: FeedbackStatus.Closed,
          closeReason: CloseReason.Spam,
          isRead: true,
        }),
      status: 200,
      response: {
        ...feedbackStub,
        data: null,
        status: FeedbackStatus.Closed,
        closeReason: CloseReason.Spam,
        isRead: true,
      },
      request: {
        url: `/v1/feedback/${feedbackStub.id}`,
        method: 'PATCH',
        contentType: 'application/json',
        body: { status: 'closed', closeReason: 'spam', isRead: true },
      },
    },
    {
      name: 'searchFeedback by address',
      call: (sut: FeedbackClient) => sut.searchFeedback({ clientIp: '2001:db8::7' }),
      status: 200,
      response: { items: [], nextCursor: null, hasMore: false },
      request: {
        url: '/v1/feedback?clientIp=2001%3Adb8%3A%3A7',
        method: 'GET',
        contentType: null,
        body: undefined,
      },
    },
    {
      name: 'deleteFeedbackByAddress',
      call: (sut: FeedbackClient) => sut.deleteFeedbackByAddress({ clientIp: '2001:db8::7' }),
      status: 200,
      response: { deleted: 100, hasMore: true },
      request: {
        url: '/v1/feedback?clientIp=2001%3Adb8%3A%3A7',
        method: 'DELETE',
        contentType: null,
        body: undefined,
      },
    },
    {
      name: 'deleteFeedback',
      call: (sut: FeedbackClient) => sut.deleteFeedback(feedbackStub.id),
      status: 204,
      body: null,
      response: undefined,
      request: { url: `/v1/feedback/${feedbackStub.id}`, method: 'DELETE', contentType: null, body: undefined },
    },
    {
      name: 'createComment',
      call: (sut: FeedbackClient) => sut.createComment('id/1', { body: 'Looking.' }),
      status: 201,
      response: commentStub,
      request: {
        url: '/v1/feedback/id%2F1/comments',
        method: 'POST',
        contentType: 'application/json',
        body: { body: 'Looking.' },
      },
    },
    {
      name: 'deleteComment',
      call: (sut: FeedbackClient) => sut.deleteComment('id/1', 'comment/1'),
      status: 204,
      body: null,
      response: undefined,
      request: {
        url: '/v1/feedback/id%2F1/comments/comment%2F1',
        method: 'DELETE',
        contentType: null,
        body: undefined,
      },
    },
    {
      name: 'searchApiKeys',
      call: (sut: FeedbackClient) => sut.searchApiKeys({}),
      status: 200,
      response: [apiKeyStub],
      request: { url: '/v1/api-keys', method: 'GET', contentType: null, body: undefined },
    },
    {
      name: 'searchApiKeys by id',
      call: (sut: FeedbackClient) => sut.searchApiKeys({ id: 'id/1' }),
      status: 200,
      response: [apiKeyStub],
      request: { url: '/v1/api-keys?id=id%2F1', method: 'GET', contentType: null, body: undefined },
    },
    {
      name: 'createApiKey',
      call: (sut: FeedbackClient) => sut.createApiKey({ name: 'Triage bot', permissions: [Permission.FeedbackRead] }),
      status: 201,
      response: { ...apiKeyStub, secret: 'fbk_secret' },
      request: {
        url: '/v1/api-keys',
        method: 'POST',
        contentType: 'application/json',
        body: { name: 'Triage bot', permissions: ['feedback.read'] },
      },
    },
    {
      name: 'updateApiKey',
      call: (sut: FeedbackClient) => sut.updateApiKey(apiKeyStub.id, { name: 'Renamed' }),
      status: 200,
      response: { ...apiKeyStub, name: 'Renamed' },
      request: {
        url: `/v1/api-keys/${apiKeyStub.id}`,
        method: 'PATCH',
        contentType: 'application/json',
        body: { name: 'Renamed' },
      },
    },
    {
      name: 'deleteApiKey',
      call: (sut: FeedbackClient) => sut.deleteApiKey(apiKeyStub.id),
      status: 204,
      body: null,
      response: undefined,
      request: { url: `/v1/api-keys/${apiKeyStub.id}`, method: 'DELETE', contentType: null, body: undefined },
    },
  ];

  describe.each(methods)('$name', ({ call, status, body, response, request }) => {
    it('sends the request and returns the response', async () => {
      const reply = body === null ? () => new Response(null, { status }) : () => jsonResponse(status, response);
      const fetch = newFetch(reply);
      const sut = createFeedbackClient({ fetch });

      const result = await call(sut);

      expect(result).toEqual(response);
      expect(requestOf(fetch)).toEqual(request);
    });

    it('throws the status and message of a refused request', async () => {
      const sut = createFeedbackClient({ fetch: newFetch(() => jsonResponse(403, { message: 'Forbidden' })) });

      const promise = call(sut);

      await expect(promise).rejects.toBeInstanceOf(FeedbackHttpError);
      await expect(promise).rejects.toMatchObject({ status: 403, body: { message: 'Forbidden' } });
    });
  });

  it('throws the validation errors of a rejected update', async () => {
    const body = {
      message: 'Validation failed',
      errors: [{ path: 'closeReason', message: 'Expected a reason to close' }],
    };
    const sut = createFeedbackClient({ fetch: newFetch(() => jsonResponse(400, body)) });

    const promise = sut.updateFeedback(feedbackStub.id, { status: FeedbackStatus.Closed });

    await expect(promise).rejects.toMatchObject({ status: 400, body });
  });
});
