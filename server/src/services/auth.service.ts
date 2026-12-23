import { Permission, SignInFailure } from '@futo-org/feedback-sdk';
import { DateTime } from 'luxon';
import { v7 } from 'uuid';
import { Constants } from '../constants.js';
import {
  type AuthDto,
  type LoginQueryDto,
  type LoginStateDto,
  mapAuthStatus,
  type SessionAuthDto,
} from '../dtos/auth.dto.js';
import { AuthType, IssuerFailure } from '../enum.js';
import { HttpError, SignInError } from '../errors.js';
import type { ApiKeyRepository } from '../repositories/api-key.repository.js';
import type { CryptoRepository } from '../repositories/crypto.repository.js';
import type { OAuthRepository } from '../repositories/oauth.repository.js';
import type { RateLimitRepository } from '../repositories/rate-limit.repository.js';
import type { SessionRepository } from '../repositories/session.repository.js';
import { toClientKey } from '../utils/client-key.js';

type Repositories = {
  apiKeyRateLimitRepository: RateLimitRepository;
  apiKeyRepository: ApiKeyRepository;
  cryptoRepository: CryptoRepository;
  oauthRepository: OAuthRepository;
  sessionRepository: SessionRepository;
  signInRateLimitRepository: RateLimitRepository;
};

type StartLoginInput = { origin: string; query: LoginQueryDto; clientIp: string | null };

type FinishLoginInput = { url: string; loginState: LoginStateDto | undefined; clientIp: string | null };

export type Credentials = { sessionToken: string | undefined; authorization: string | null };

export class AuthService {
  constructor(private repositories: Repositories) {}

  async startLogin({ origin, query: { returnTo, prompt }, clientIp }: StartLoginInput) {
    await this.requireWithinRateLimit(clientIp);
    const result = await this.repositories.oauthRepository.authorize({
      redirectUri: `${origin}${Constants.OAuth.CallbackPath}`,
      prompt,
    });
    if (!result.success) {
      throw new SignInError(toSignInFailure(result.failure));
    }

    const { url, state, nonce, codeVerifier } = result;
    const loginState: LoginStateDto = { state, nonce, codeVerifier, returnTo: getReturnPath(origin, returnTo) };

    return { url, loginState };
  }

  async finishLogin({ url, loginState, clientIp }: FinishLoginInput) {
    await this.requireWithinRateLimit(clientIp);
    if (!loginState) {
      throw new SignInError(SignInFailure.Expired);
    }

    const { returnTo, ...oauth } = loginState;
    const result = await this.repositories.oauthRepository.getProfile({ url, ...oauth });
    if (!result.success) {
      throw new SignInError(toSignInFailure(result.failure));
    }

    const { sub, name, email, roles } = result.profile;
    const role = requireStaffRole(roles);
    const token = this.repositories.cryptoRepository.randomToken();
    const createdAt = DateTime.utc();
    await this.repositories.sessionRepository.create({
      id: v7(),
      tokenHash: await this.repositories.cryptoRepository.hashSha256(token),
      userId: sub,
      name,
      email,
      role,
      createdAt: createdAt.toJSDate().toISOString(),
      expiresAt: createdAt.plus({ seconds: Constants.Session.MaxAgeSeconds }).toJSDate().toISOString(),
    });

    return { token, returnTo: `${new URL(url).origin}${returnTo}` };
  }

  async requireAdmin(credentials: Credentials): Promise<SessionAuthDto> {
    const auth = await this.authenticate(credentials);
    if (auth.type !== AuthType.Session) {
      throw HttpError.forbidden();
    }

    return auth;
  }

  async requirePermissions(credentials: Credentials, permissions: Permission[]): Promise<AuthDto> {
    const auth = await this.authenticate(credentials);
    if (permissions.some((permission) => !auth.permissions.includes(permission))) {
      throw HttpError.forbidden();
    }

    return auth;
  }

  getStatus(auth: SessionAuthDto) {
    return mapAuthStatus(auth);
  }

  async logout(token: string) {
    const session = await this.getSession(token);
    if (session) {
      await this.repositories.sessionRepository.delete(session.id);
    }
  }

  private async requireWithinRateLimit(clientIp: string | null) {
    const { success } = await this.repositories.signInRateLimitRepository.limit(toClientKey(clientIp));
    if (!success) {
      throw new SignInError(SignInFailure.RateLimited);
    }
  }

  private authenticate({ sessionToken, authorization }: Credentials) {
    return authorization === null ? this.authenticateSession(sessionToken) : this.authenticateApiKey(authorization);
  }

  private async authenticateSession(token: string | undefined): Promise<SessionAuthDto> {
    const session = await this.getSession(token);
    if (!session || DateTime.fromISO(session.expiresAt) <= DateTime.utc()) {
      throw HttpError.unauthenticated();
    }

    const { userId, name, email, role } = session;
    return {
      type: AuthType.Session,
      user: { id: userId, name, email },
      role,
      permissions: Object.values(Permission),
    };
  }

  private async authenticateApiKey(authorization: string): Promise<AuthDto> {
    const secret = Constants.ApiKey.BearerPattern.exec(authorization)?.[1];
    const apiKey =
      secret &&
      (await this.repositories.apiKeyRepository.getByKeyHash(
        await this.repositories.cryptoRepository.hashSha256(secret),
      ));
    if (!apiKey) {
      throw HttpError.unauthenticated();
    }

    const { id, name, permissions } = apiKey;
    const { success } = await this.repositories.apiKeyRateLimitRepository.limit(id);
    if (!success) {
      throw HttpError.tooManyRequests();
    }

    return { type: AuthType.ApiKey, apiKey: { id, name }, permissions };
  }

  private async getSession(token: string | undefined) {
    if (!token) {
      return undefined;
    }

    const tokenHash = await this.repositories.cryptoRepository.hashSha256(token);
    return this.repositories.sessionRepository.getByTokenHash(tokenHash);
  }
}

const toSignInFailure = (failure: IssuerFailure) =>
  failure === IssuerFailure.Unavailable ? SignInFailure.Unavailable : SignInFailure.Failed;

const getReturnPath = (origin: string, returnTo = Constants.OAuth.DefaultReturnTo) => {
  const url = URL.parse(returnTo, origin);
  if (!url || url.origin !== origin) {
    return Constants.OAuth.DefaultReturnTo;
  }

  return `${url.pathname}${url.search}${url.hash}`;
};

const requireStaffRole = (roles: string[]) => {
  const role = Constants.OAuth.StaffRoles.find(({ claim }) => roles.includes(claim))?.role;
  if (!role) {
    throw new SignInError(SignInFailure.NoAccess);
  }

  return role;
};
