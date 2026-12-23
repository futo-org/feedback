import { type Permission, SignInFailure } from '@futo-org/feedback-sdk';
import { Constants } from '../constants.js';
import type { AuthDto, SessionAuthDto } from '../dtos/auth.dto.js';
import { HttpError, SignInError } from '../errors.js';
import type { AppRequest } from '../router.js';
import type { Credentials } from '../services/auth.service.js';
import { getCookie } from '../utils/cookie.js';

export type AuthRequest = AppRequest & { auth: AuthDto };

export type AdminRequest = AppRequest & { auth: SessionAuthDto };

export const getSessionToken = ({ headers }: AppRequest) => getCookie(headers, Constants.Cookies.Session.name);

export const requireAdmin = async (request: AppRequest) => {
  request.auth = await request.app.authService.requireAdmin(requireCredentials(request));
};

export const requirePermissions =
  (...permissions: Permission[]) =>
  async (request: AppRequest) => {
    request.auth = await request.app.authService.requirePermissions(requireCredentials(request), permissions);
  };

export const requireOwnOrigin = (request: AppRequest) => {
  if (Constants.Http.SafeMethods.has(request.method) || !getSessionToken(request)) {
    return;
  }

  if (!isOwnOrigin(request)) {
    throw HttpError.forbidden();
  }
};

export const requireNavigation = ({ headers }: AppRequest) => {
  const destination = headers.get(Constants.Http.FetchDestinationHeader);
  if (destination !== null && destination !== Constants.Http.DocumentDestination) {
    throw new SignInError(SignInFailure.Failed);
  }
};

const isOwnOrigin = ({ headers, url }: AppRequest) => headers.get(Constants.Http.OriginHeader) === new URL(url).origin;

const requireCredentials = (request: AppRequest): Credentials => {
  const authorization = request.headers.get(Constants.Http.AuthorizationHeader);
  if (authorization === null) {
    requireOwnOrigin(request);
  }

  return { sessionToken: getSessionToken(request), authorization };
};
