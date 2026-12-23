import { Constants as Sdk, SignInFailure } from '@futo-org/feedback-sdk';
import { Constants } from '../constants.js';
import { loginQuerySchema, loginStateSchema } from '../dtos/auth.dto.js';
import { SignInError } from '../errors.js';
import { type AdminRequest, getSessionToken } from '../middleware/auth.js';
import type { LoggingRepository } from '../repositories/logging.repository.js';
import type { AppRequest } from '../router.js';
import { getClientIp } from '../utils/client-ip.js';
import { clearCookie, getCookie, serializeCookie } from '../utils/cookie.js';
import { decodeJsonToken, encodeJsonToken } from '../utils/json-token.js';

const { Cookies, Http } = Constants;

export const startLogin = async ({ app, url, query, headers }: AppRequest) => {
  const { url: location, loginState } = await app.authService.startLogin({
    origin: new URL(url).origin,
    query: loginQuerySchema.parse(query),
    clientIp: getClientIp(headers),
  });
  return redirect(location, [serializeCookie(Cookies.OAuthState, encodeJsonToken(loginState))]);
};

export const finishLogin = async ({ app, url, headers }: AppRequest) => {
  const { data: loginState } = loginStateSchema.safeParse(
    decodeJsonToken(getCookie(headers, Cookies.OAuthState.name) ?? ''),
  );
  const { token, returnTo } = await app.authService.finishLogin({
    url,
    loginState,
    clientIp: getClientIp(headers),
  });
  return redirect(returnTo, [serializeCookie(Cookies.Session, token), clearCookie(Cookies.OAuthState)]);
};

export const redirectToSignInFailure = (error: unknown, logger: LoggingRepository) => {
  if (!(error instanceof SignInError)) {
    logger.error(error);
  }

  const reason = error instanceof SignInError ? error.reason : SignInFailure.Failed;
  return redirect(`${Sdk.SignInFailure.Path}?${Sdk.SignInFailure.ReasonParam}=${reason}`);
};

export const logout = async (request: AppRequest) => {
  const token = getSessionToken(request);
  if (!token) {
    return new Response(null);
  }

  await request.app.authService.logout(token);
  return new Response(null, { headers: [[Http.SetCookieHeader, clearCookie(Cookies.Session)]] });
};

export const getAuthStatus = ({ app, auth }: AdminRequest) => app.authService.getStatus(auth);

const redirect = (location: string, cookies: string[] = []) =>
  new Response(null, {
    status: Http.Status.Found,
    headers: [
      [Http.LocationHeader, location],
      ...cookies.map((cookie): [string, string] => [Http.SetCookieHeader, cookie]),
    ],
  });
