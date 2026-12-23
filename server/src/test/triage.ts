import type { ApiKeyCreateResponseDto, CommentResponseDto, Permission } from '@futo-org/feedback-sdk';
import { env } from 'cloudflare:workers';
import { newProfile, signIn } from './auth.js';
import { deliver, submitJson } from './delivery.js';
import { fakeFetch } from './fake-fetch.js';
import { newClientIp, newSiteverify, newSubmit, request } from './helpers.js';
import { newMessage } from './intake.js';
import { type IdentityProfile, newIssuer } from './issuer.js';

export type Caller = Record<string, string>;

export const anonymous: Caller = {};

export const withKey = (secret: string): Caller => ({ authorization: `Bearer ${secret}` });

export const signInAdmin = async (profile: Partial<IdentityProfile> = {}): Promise<Caller> => {
  const issuer = await newIssuer();
  fakeFetch(issuer, newSiteverify());
  const { cookie } = await signIn(issuer, { profile: newProfile(profile) });
  return { cookie, origin: 'https://feedback.futo.tech' };
};

export const statusOf = async (response: Promise<Response>) => {
  const { status } = await response;
  return status;
};

export const resetFeedback = () =>
  env.DB.batch([
    env.DB.prepare('DELETE FROM comment'),
    env.DB.prepare('DELETE FROM attachment'),
    env.DB.prepare('DELETE FROM feedback'),
    env.DB.prepare('DELETE FROM feedback_search'),
  ]);

export const countSearchEntries = async (id: string) => {
  const row = await env.DB.prepare(
    'SELECT COUNT(*) AS count FROM feedback_search WHERE rowid = (SELECT seq FROM feedback WHERE id = ?1)',
  )
    .bind(id)
    .first<{ count: number }>();
  return row?.count;
};

export const submitFeedback = async ({
  ip = newClientIp(),
  ...overrides
}: Record<string, unknown> & { ip?: string } = {}) => {
  const response = await submitJson(newSubmit(overrides), { ip });
  const { id } = await response.json<{ id: string }>();
  return id;
};

type MessageOverrides = Partial<ReturnType<typeof newMessage>>;

export const storeReports = async (count: number, overrides: MessageOverrides) => {
  const messages = Array.from({ length: count }, () => ({ ...newMessage(), ...overrides }));
  await deliver(messages);
  return messages.map(({ id }) => id);
};

export const storeReport = async (overrides: MessageOverrides) => {
  const [id] = await storeReports(1, overrides);
  return id;
};

const sendJson = (method: string, path: string, caller: Caller, body: unknown) =>
  request(path, {
    method,
    headers: { ...caller, 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

export const searchFeedback = (caller: Caller, params: Record<string, string> = {}) =>
  request(`/v1/feedback?${new URLSearchParams(params).toString()}`, { headers: caller });

export const searchProjects = (caller: Caller, params: Record<string, string> = {}) =>
  request(`/v1/projects?${new URLSearchParams(params).toString()}`, { headers: caller });

export const getFeedback = (caller: Caller, id: string) => request(`/v1/feedback/${id}`, { headers: caller });

export const updateFeedback = (caller: Caller, id: string, body: unknown) =>
  sendJson('PATCH', `/v1/feedback/${id}`, caller, body);

export const deleteFeedback = (caller: Caller, id: string) =>
  request(`/v1/feedback/${id}`, { method: 'DELETE', headers: caller });

export const createComment = (caller: Caller, feedbackId: string, body: unknown) =>
  sendJson('POST', `/v1/feedback/${feedbackId}/comments`, caller, body);

export const addComment = async (caller: Caller, feedbackId: string, body: string) => {
  const response = await createComment(caller, feedbackId, { body });
  return response.json<CommentResponseDto>();
};

export const deleteComment = (caller: Caller, feedbackId: string, commentId: string) =>
  request(`/v1/feedback/${feedbackId}/comments/${commentId}`, { method: 'DELETE', headers: caller });

export const deleteFeedbackFrom = (caller: Caller, params: Record<string, string>) =>
  request(`/v1/feedback?${new URLSearchParams(params).toString()}`, { method: 'DELETE', headers: caller });

export const getDeletedInOrder = async () => {
  const { results } = await env.DB.prepare(
    'SELECT id FROM feedback WHERE deleted_at IS NOT NULL AND updated_at = deleted_at ORDER BY update_seq',
  ).all<{ id: string }>();
  return results.map(({ id }) => id);
};

export const searchApiKeys = (caller: Caller, params: Record<string, string> = {}) =>
  request(`/v1/api-keys?${new URLSearchParams(params).toString()}`, { headers: caller });

export const createApiKey = (caller: Caller, body: unknown) => sendJson('POST', '/v1/api-keys', caller, body);

export const updateApiKey = (caller: Caller, id: string, body: unknown) =>
  sendJson('PATCH', `/v1/api-keys/${id}`, caller, body);

export const deleteApiKey = (caller: Caller, id: string) =>
  request(`/v1/api-keys/${id}`, { method: 'DELETE', headers: caller });

export const newApiKey = async (admin: Caller, permissions: Permission[], name = 'Triage bot') => {
  const response = await createApiKey(admin, { name, permissions });
  return response.json<ApiKeyCreateResponseDto>();
};
