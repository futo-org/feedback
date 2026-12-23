import { env } from 'cloudflare:workers';
import { newClientIp, request } from './helpers.js';
import type { IdentityProfile, Issuer } from './issuer.js';

type SignInOptions = { query?: string; ip?: string; fetchDest?: string; send?: typeof request };

type SetCookie = { value: string; attributes: Set<string> };

export const sessionCookieName = '__Host-feedback_access_token';
export const stateCookieName = '__Host-feedback_oauth_state';

export const getSetCookies = (response: Response): Record<string, SetCookie> =>
  Object.fromEntries(
    response.headers.getSetCookie().map((header) => {
      const [pair, ...attributes] = header.split('; ');
      const separator = pair.indexOf('=');
      return [pair.slice(0, separator), { value: pair.slice(separator + 1), attributes: new Set(attributes) }];
    }),
  );

export const newProfile = (overrides: Partial<IdentityProfile> = {}): IdentityProfile => ({
  sub: `staff-${crypto.randomUUID()}`,
  email: 'avery@futo.org',
  name: 'Avery Admin',
  role: 'feedback-admin',
  ...overrides,
});

const newBrowserHeaders = ({ ip = newClientIp(), fetchDest }: SignInOptions) => ({
  'CF-Connecting-IP': ip,
  ...(fetchDest && { 'Sec-Fetch-Dest': fetchDest }),
});

export const startSignIn = async ({ query = '', send = request, ...options }: SignInOptions = {}) => {
  const response = await send(`/v1/auth/login${query}`, { redirect: 'manual', headers: newBrowserHeaders(options) });
  const state = getSetCookies(response)[stateCookieName];
  return {
    response,
    authorizationUrl: response.headers.get('location') ?? '',
    stateCookie: state ? `${stateCookieName}=${state.value}` : '',
  };
};

export const finishSignIn = (
  callbackQuery: string,
  stateCookie: string,
  { send = request, ...options }: SignInOptions = {},
) =>
  send(`/v1/auth/callback?${callbackQuery}`, {
    redirect: 'manual',
    headers: { ...newBrowserHeaders(options), ...(stateCookie && { cookie: stateCookie }) },
  });

export const signIn = async (
  issuer: Issuer,
  { profile = newProfile(), ...options }: SignInOptions & { profile?: IdentityProfile } = {},
) => {
  const { authorizationUrl, stateCookie } = await startSignIn(options);
  const { code, state } = issuer.authorize(authorizationUrl, profile);
  const response = await finishSignIn(new URLSearchParams({ code, state }).toString(), stateCookie, options);
  const token = getSetCookies(response)[sessionCookieName]?.value ?? '';
  return { response, token, cookie: `${sessionCookieName}=${token}` };
};

export const getSessionRows = async (userId: string) => {
  const { results } = await env.DB.prepare('SELECT * FROM session WHERE user_id = ?1')
    .bind(userId)
    .all<Record<string, unknown>>();
  return results;
};
