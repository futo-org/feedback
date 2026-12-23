import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionRepository } from '../repositories/session.repository.js';
import {
  finishSignIn,
  getSessionRows,
  getSetCookies,
  newProfile,
  sessionCookieName,
  signIn,
  startSignIn,
  stateCookieName,
} from '../test/auth.js';
import { fakeFetch } from '../test/fake-fetch.js';
import { newClientIp, request, sha256Hex, uuidV7 } from '../test/helpers.js';
import { newIsolate } from '../test/isolate.js';
import { type Issuer, newIssuer } from '../test/issuer.js';

const twelveHours = 12 * 60 * 60 * 1000;
const figureSpace = '\u{2000}';

const getStatus = (cookie?: string) => request('/v1/auth/status', { headers: cookie ? { cookie } : {} });

const logout = (cookie?: string) =>
  request('/v1/auth/logout', {
    method: 'POST',
    headers: cookie ? { cookie, origin: 'https://feedback.futo.tech' } : {},
  });

const expectSignInFailure = (response: Response, reason: string) => {
  expect(response.status).toBe(302);
  expect(response.headers.get('location')).toBe(`/sign-in-failed?reason=${reason}`);
  expect(getSetCookies(response)[sessionCookieName]).toBeUndefined();
};

describe('auth', () => {
  let issuer: Issuer;
  let fetchSpy: ReturnType<typeof fakeFetch>;

  beforeEach(async () => {
    issuer = await newIssuer();
    fetchSpy = fakeFetch(issuer);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('GET /v1/auth/login', () => {
    it('redirects to the issuer with pkce, state and nonce', async () => {
      const { response, authorizationUrl } = await startSignIn();

      expect(response.status).toBe(302);
      const { origin, pathname, searchParams } = new URL(authorizationUrl);
      expect(origin + pathname).toBe('https://staff.idp.test/staff/authorize');
      expect(Object.fromEntries(searchParams)).toEqual({
        response_type: 'code',
        client_id: 'feedback',
        redirect_uri: 'https://feedback.futo.tech/v1/auth/callback',
        scope: 'openid email profile',
        state: expect.stringMatching(/^[\w-]{20,}$/),
        nonce: expect.stringMatching(/^[\w-]{20,}$/),
        code_challenge: expect.stringMatching(/^[\w-]{43}$/),
        code_challenge_method: 'S256',
      });
    });

    it('asks the issuer to offer another account', async () => {
      const { authorizationUrl } = await startSignIn({ query: '?prompt=select_account' });

      expect(new URL(authorizationUrl).searchParams.get('prompt')).toBe('select_account');
    });

    it.each(['none', 'create', '', 'select_account&prompt=none'])('ignores the prompt %j', async (prompt) => {
      const { response, authorizationUrl } = await startSignIn({ query: `?prompt=${prompt}` });

      expect(response.status).toBe(302);
      expect(new URL(authorizationUrl).searchParams.has('prompt')).toBe(false);
    });

    it('keeps the login state in a short-lived cookie', async () => {
      const { response } = await startSignIn();

      expect(getSetCookies(response)[stateCookieName].attributes).toEqual(
        new Set(['Path=/', 'Max-Age=300', 'HttpOnly', 'Secure', 'SameSite=Lax']),
      );
    });

    it.each([
      ['https://evil.test/admin', '?returnTo=https%3A%2F%2Fevil.test%2Fadmin'],
      ['//evil.test', '?returnTo=%2F%2Fevil.test'],
      [String.raw`/\evil.test`, '?returnTo=%2F%5Cevil.test'],
      ['two returnTo values', '?returnTo=%2Fadmin%2Fa&returnTo=%2Fadmin%2Fb'],
      ['no returnTo', ''],
    ])('returns to /admin for %s', async (_, query) => {
      const { response } = await signIn(issuer, { query });

      expect(response.status).toBe(302);
      expect(response.headers.get('location')).toBe('https://feedback.futo.tech/admin');
    });

    it('returns to the same-origin path it was given', async () => {
      const { response } = await signIn(issuer, {
        query: '?returnTo=%2Fadmin%2Ffeedback%3Fstatus%3Dopen',
      });

      expect(response.headers.get('location')).toBe('https://feedback.futo.tech/admin/feedback?status=open');
    });

    it.each([
      ['cannot be reached', 'unavailable', () => Promise.reject(new TypeError('Network connection lost.'))],
      ['answers 5xx', 'unavailable', () => Promise.resolve(new Response('upstream error', { status: 502 }))],
      ['answers without its configuration', 'failed', () => Promise.resolve(new Response('', { status: 404 }))],
    ])('sends the browser to the failure page when the issuer %s', async (_, reason, answer) => {
      fetchSpy.mockImplementationOnce(answer);

      const { response } = await startSignIn({ send: newIsolate() });

      expectSignInFailure(response, reason);
      expect(getSetCookies(response)[stateCookieName]).toBeUndefined();
    });
  });

  describe('GET /v1/auth/callback', () => {
    it('creates a session and sets the session cookie', async () => {
      const profile = newProfile();

      const { response, token } = await signIn(issuer, { profile });

      expect(response.status).toBe(302);
      const cookies = getSetCookies(response);
      expect(cookies[sessionCookieName].attributes).toEqual(
        new Set(['Path=/', 'Max-Age=43200', 'HttpOnly', 'Secure', 'SameSite=Lax']),
      );
      expect(cookies[stateCookieName]).toEqual({
        value: '',
        attributes: new Set(['Path=/', 'Max-Age=0', 'HttpOnly', 'Secure', 'SameSite=Lax']),
      });
      const [session] = await getSessionRows(profile.sub);
      expect(session).toEqual({
        id: expect.stringMatching(uuidV7),
        token_hash: await sha256Hex(token),
        user_id: profile.sub,
        name: 'Avery Admin',
        email: 'avery@futo.org',
        role: 'admin',
        created_at: expect.any(String),
        expires_at: expect.any(String),
      });
      expect(Date.parse(String(session.expires_at)) - Date.parse(String(session.created_at))).toBe(twelveHours);
    });

    it('stores only a hash of the session token', async () => {
      const profile = newProfile();

      const { token } = await signIn(issuer, { profile });

      expect(token).toMatch(/^[\w-]{43}$/);
      expect(JSON.stringify(await getSessionRows(profile.sub))).not.toContain(token);
    });

    it.each([
      ['a role', { role: 'feedback-admin' }],
      ['a role list, first', { role: 'feedback-admin,other-app' }],
      ['a role list, last', { role: 'other-app,feedback-admin' }],
      ['a role list with spaces', { role: ' other-app , feedback-admin ' }],
      ['several grants, first', { roles: [['feedback-admin'], ['other-app']] }],
      ['several grants, last', { roles: [['other-app'], ['reports', 'feedback-admin']] }],
      ['a single grant', { roles: [['feedback-admin']] }],
      ['flat roles', { roles: ['other-app', 'feedback-admin'] }],
      ['a single flat role', { roles: ['feedback-admin'] }],
      ['flat and grouped roles', { roles: ['other-app', ['feedback-admin']] }],
      ['role when roles lacks it', { role: 'feedback-admin', roles: [['other-app'], ['reports']] }],
      ['roles when role lacks it', { role: 'other-app', roles: [['feedback-admin'], ['other-app']] }],
      ['role and roles', { role: 'feedback-admin', roles: ['feedback-admin'] }],
      ['role next to unusable roles', { role: 'feedback-admin', roles: { 'other-app': {} } }],
      ['roles next to a null role', { role: null, roles: [['feedback-admin']] }],
      ['roles among other types', { roles: [1, null, { name: 'other-app' }, ['feedback-admin', 1, null]] }],
    ])('signs in a user with the role from %s', async (_, claims) => {
      const { response, cookie } = await signIn(issuer, { profile: newProfile({ role: undefined, ...claims }) });

      expect(response.status).toBe(302);
      const status = await getStatus(cookie);
      expect(status.status).toBe(200);
    });

    it.each([
      ['no claim', {}],
      ['an empty role', { role: '' }],
      ['only separators', { role: ' , ,' }],
      ['another role', { role: 'other-app' }],
      ['other roles in a list', { role: 'feedback-reviewer,other-app' }],
      ['empty roles', { roles: [] }],
      ['empty grants', { roles: [[], []] }],
      ['other roles in several grants', { roles: [['other-app'], ['reports']] }],
      ['other roles in a single grant', { roles: [['other-app']] }],
      ['other flat roles', { roles: ['other-app', 'reports'] }],
      ['other roles in both claims', { role: 'other-app', roles: ['reports', ['other-app']] }],
      ['a longer role name', { role: 'feedback-admin-readonly' }],
      ['a prefixed role name', { role: 'xfeedback-admin' }],
      ['another case', { role: 'Feedback-Admin' }],
      ['longer role names in grants', { roles: [['feedback-admin-readonly'], ['xfeedback-admin']] }],
      ['longer flat role names', { roles: ['feedback-admin-readonly', 'xfeedback-admin'] }],
      ['a name split over both claims', { role: 'feedback', roles: ['-admin'] }],
      ['a comma list inside roles', { roles: ['other-app,feedback-admin', ['reports,feedback-admin']] }],
      ['another claim', { feedback_roles: ['feedback-admin'] }],
      ['a null role', { role: null }],
      ['a number role', { role: 1 }],
      ['an object role', { role: { 'feedback-admin': {} } }],
      ['an array role', { role: ['feedback-admin'] }],
      ['null roles', { roles: null }],
      ['string roles', { roles: 'feedback-admin' }],
      ['object roles', { roles: { 'feedback-admin': {} } }],
      ['object entries', { roles: [{ 'feedback-admin': {} }] }],
      ['roles nested too deep', { roles: [[['feedback-admin']]] }],
    ])('refuses a user with %s', async (_, claims) => {
      const profile = newProfile({ role: undefined, ...claims });

      const { response } = await signIn(issuer, { profile });

      expectSignInFailure(response, 'no-access');
      expect(await getSessionRows(profile.sub)).toEqual([]);
    });

    it('rejects a state from another sign in', async () => {
      const profile = newProfile();
      const { stateCookie } = await startSignIn();
      const other = await startSignIn();
      const { code, state } = issuer.authorize(other.authorizationUrl, profile);

      const response = await finishSignIn(new URLSearchParams({ code, state }).toString(), stateCookie);

      expectSignInFailure(response, 'failed');
      expect(await getSessionRows(profile.sub)).toEqual([]);
    });

    it('rejects a callback without the state cookie', async () => {
      const profile = newProfile();
      const { authorizationUrl } = await startSignIn();
      const { code, state } = issuer.authorize(authorizationUrl, profile);

      const response = await finishSignIn(new URLSearchParams({ code, state }).toString(), '');

      expectSignInFailure(response, 'expired');
      expect(await getSessionRows(profile.sub)).toEqual([]);
    });

    it('rejects a garbled state cookie', async () => {
      const response = await finishSignIn('code=code-1&state=state-1', `${stateCookieName}=not-base64-json`);

      expectSignInFailure(response, 'expired');
    });

    it('rejects an error from the issuer', async () => {
      const { authorizationUrl, stateCookie } = await startSignIn();
      const state = new URL(authorizationUrl).searchParams.get('state') ?? '';

      const response = await finishSignIn(
        new URLSearchParams({ error: 'access_denied', state }).toString(),
        stateCookie,
      );

      expectSignInFailure(response, 'failed');
    });

    it('rejects an id token with another nonce', async () => {
      const profile = newProfile();
      const { authorizationUrl, stateCookie } = await startSignIn();
      const { code, state } = issuer.authorize(authorizationUrl, profile, { nonce: 'another-nonce' });

      const response = await finishSignIn(new URLSearchParams({ code, state }).toString(), stateCookie);

      expectSignInFailure(response, 'failed');
      expect(await getSessionRows(profile.sub)).toEqual([]);
    });

    it('logs a rejected sign-in as one line of text', async () => {
      const debug = vi.spyOn(console, 'debug').mockReturnValue();
      const { authorizationUrl, stateCookie } = await startSignIn();
      const { code, state } = issuer.authorize(authorizationUrl, newProfile(), { nonce: 'another-nonce' });

      await finishSignIn(new URLSearchParams({ code, state }).toString(), stateCookie);

      const logged = debug.mock.calls.flat();
      expect(logged).toContainEqual('Sign-in rejected: unexpected JWT claim value encountered');
      expect(logged).not.toContainEqual(expect.any(Error));
    });

    it('rejects a code that was already used', async () => {
      const profile = newProfile();
      const { authorizationUrl, stateCookie } = await startSignIn();
      const callback = new URLSearchParams(issuer.authorize(authorizationUrl, profile)).toString();
      await finishSignIn(callback, stateCookie);

      const response = await finishSignIn(callback, stateCookie);

      expectSignInFailure(response, 'failed');
      expect(await getSessionRows(profile.sub)).toHaveLength(1);
    });

    it.each([
      ['cannot be reached', () => Promise.reject(new TypeError('Network connection lost.'))],
      ['answers 5xx', () => Promise.resolve(new Response('upstream error', { status: 502 }))],
    ])('reports the issuer unavailable when the token endpoint %s', async (_, answer) => {
      const profile = newProfile();
      const { authorizationUrl, stateCookie } = await startSignIn();
      const { code, state } = issuer.authorize(authorizationUrl, profile);
      fetchSpy.mockImplementationOnce(answer);

      const response = await finishSignIn(new URLSearchParams({ code, state }).toString(), stateCookie);

      expectSignInFailure(response, 'unavailable');
      expect(await getSessionRows(profile.sub)).toEqual([]);
    });

    it('reports a failed sign in when the session cannot be stored', async () => {
      const profile = newProfile();
      vi.spyOn(SessionRepository.prototype, 'create').mockRejectedValueOnce(new Error('D1_ERROR'));

      const { response } = await signIn(issuer, { profile });

      expectSignInFailure(response, 'failed');
      expect(await getSessionRows(profile.sub)).toEqual([]);
    });

    it('reflects nothing from the callback url', async () => {
      const { response: login, stateCookie } = await startSignIn({ query: '?returnTo=%2Fadmin%2Fapi-keys' });
      const state = new URL(login.headers.get('location') ?? '').searchParams.get('state') ?? '';
      const callback = new URLSearchParams({
        error: 'access_denied',
        error_description: 'evil text',
        reason: 'no-access',
        returnTo: 'https://evil.test',
        state,
      });

      const response = await finishSignIn(callback.toString(), stateCookie);

      expectSignInFailure(response, 'failed');
    });

    it('signs in through an http issuer', async () => {
      const httpIssuer = await newIssuer({ url: 'http://localhost:9180/staff' });
      fakeFetch(httpIssuer);
      const send = newIsolate({ OIDC_ISSUER: 'http://localhost:9180/staff' });

      const { response, token } = await signIn(httpIssuer, { send });

      expect(response.status).toBe(302);
      expect(token).not.toBe('');
    });
  });

  describe('sign-in rate limit', () => {
    it('limits one client to 20 login and callback requests a minute', async () => {
      const ip = newClientIp();
      for (let index = 0; index < 10; index++) {
        const { response } = await signIn(issuer, { ip });
        expect(response.headers.get('location')).toBe('https://feedback.futo.tech/admin');
      }
      const { authorizationUrl, stateCookie } = await startSignIn();
      const callback = new URLSearchParams(issuer.authorize(authorizationUrl, newProfile())).toString();
      const calls = fetchSpy.mock.calls.length;

      const { response: login } = await startSignIn({ ip });
      const refused = await finishSignIn(callback, stateCookie, { ip });

      expectSignInFailure(login, 'rate-limited');
      expectSignInFailure(refused, 'rate-limited');
      expect(fetchSpy).toHaveBeenCalledTimes(calls);
      const other = await finishSignIn(callback, stateCookie);
      expect(other.headers.get('location')).toBe('https://feedback.futo.tech/admin');
    });

    it('limits one IPv6 /64 to 20 login requests a minute', async () => {
      const prefix = newClientIp().split(':').slice(0, 4).join(':');
      for (let index = 1; index <= 20; index++) {
        const { stateCookie } = await startSignIn({ ip: `${prefix}::${index}` });
        expect(stateCookie).not.toBe('');
      }

      const { response } = await startSignIn({ ip: `${prefix}:ffff::1` });

      expectSignInFailure(response, 'rate-limited');
    });

    it.each(['image', 'iframe', 'empty'])(
      'refuses login and callback as %s without counting them',
      async (fetchDest) => {
        const ip = newClientIp();
        for (let index = 0; index < 10; index++) {
          const { response: login } = await startSignIn({ ip, fetchDest });
          const callback = await finishSignIn('', '', { ip, fetchDest });
          expectSignInFailure(login, 'failed');
          expectSignInFailure(callback, 'failed');
        }
        expect(fetchSpy).not.toHaveBeenCalled();

        const { response } = await signIn(issuer, { ip, fetchDest: 'document' });

        expect(response.headers.get('location')).toBe('https://feedback.futo.tech/admin');
      },
    );
  });

  describe('issuer discovery', () => {
    const discoveryUrl = 'https://staff.idp.test/staff/.well-known/openid-configuration';

    const countDiscoveries = () => fetchSpy.mock.calls.filter(([input]) => String(input) === discoveryUrl).length;

    it('is fetched once for repeated sign ins', async () => {
      const send = newIsolate();

      await signIn(issuer, { send });
      const { token } = await signIn(issuer, { send });

      expect(token).not.toBe('');
      expect(countDiscoveries()).toBe(1);
    });

    it.each([
      ['kept for 5 minutes', 5 * 60 * 1000 - 1, 1],
      ['fetched again after 5 minutes', 5 * 60 * 1000, 2],
    ])('is %s', async (_, elapsed, count) => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-01T00:00:00.000Z') });
      const send = newIsolate();
      await startSignIn({ send });
      vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z').getTime() + elapsed);

      const { stateCookie } = await startSignIn({ send });

      expect(stateCookie).not.toBe('');
      expect(countDiscoveries()).toBe(count);
    });

    it('is fetched again after a failure', async () => {
      const send = newIsolate();
      fetchSpy.mockImplementationOnce(() => Promise.resolve(new Response('upstream error', { status: 502 })));
      const { response } = await startSignIn({ send });
      expectSignInFailure(response, 'unavailable');

      const { stateCookie } = await startSignIn({ send });

      expect(stateCookie).not.toBe('');
      expect(countDiscoveries()).toBe(2);
    });
  });

  describe('GET /v1/auth/status', () => {
    it('returns the signed-in user and role', async () => {
      const profile = newProfile({ name: 'Riley Admin', email: 'riley@futo.org' });
      const { cookie } = await signIn(issuer, { profile });

      const response = await getStatus(cookie);

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        user: { id: profile.sub, name: 'Riley Admin', email: 'riley@futo.org' },
        role: 'admin',
      });
    });

    it.each([
      ['no cookie', undefined],
      ['an unknown token', '__Host-feedback_access_token=unknown-token'],
      ['an empty token', '__Host-feedback_access_token='],
    ])('answers 401 for %s', async (_, cookie) => {
      const response = await getStatus(cookie);

      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ message: 'Unauthenticated' });
    });

    it('answers 401 for a session token in a cookie without the __Host- prefix', async () => {
      const { token } = await signIn(issuer);

      const response = await getStatus(`feedback_access_token=${token}`);

      expect(response.status).toBe(401);
    });

    it('keeps the session when a cookie with a figure space before the same name comes first', async () => {
      const { cookie } = await signIn(issuer);

      const response = await getStatus(`${figureSpace}${sessionCookieName}=planted; ${cookie}`);

      expect(response.status).toBe(200);
    });

    it.each([
      ['accepts a session one second before expiry', twelveHours - 1000, 200],
      ['refuses a session at expiry', twelveHours, 401],
      ['refuses a session after expiry', twelveHours + 60_000, 401],
    ])('%s', async (_, elapsed, status) => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-01T00:00:00.000Z') });
      const { cookie } = await signIn(issuer);
      vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z').getTime() + elapsed);

      const response = await getStatus(cookie);

      expect(response.status).toBe(status);
    });
  });

  describe('POST /v1/auth/logout', () => {
    it('ends the session and clears the cookie', async () => {
      const profile = newProfile();
      const { cookie } = await signIn(issuer, { profile });

      const response = await logout(cookie);

      expect(response.status).toBe(200);
      expect(getSetCookies(response)[sessionCookieName]).toEqual({
        value: '',
        attributes: new Set(['Path=/', 'Max-Age=0', 'HttpOnly', 'Secure', 'SameSite=Lax']),
      });
      expect(await getSessionRows(profile.sub)).toEqual([]);
      const status = await getStatus(cookie);
      expect(status.status).toBe(401);
    });

    it('answers 200 for a session that already ended', async () => {
      const { cookie } = await signIn(issuer);
      await logout(cookie);

      const response = await logout(cookie);

      expect(response.status).toBe(200);
    });

    it('answers 200 without a session and leaves the cookie alone', async () => {
      const response = await logout();

      expect(response.status).toBe(200);
      expect(getSetCookies(response)).toEqual({});
    });
  });
});
