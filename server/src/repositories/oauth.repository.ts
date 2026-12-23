import {
  allowInsecureRequests,
  authorizationCodeGrant,
  buildAuthorizationUrl,
  calculatePKCECodeChallenge,
  ClientSecretPost,
  customFetch,
  type Configuration,
  type CustomFetch,
  discovery,
  enableNonRepudiationChecks,
  fetchUserInfo,
  randomNonce,
  randomPKCECodeVerifier,
  randomState,
} from 'openid-client';
import type { LoginPrompt } from '@futo-org/feedback-sdk';
import { z } from 'zod';
import { Constants } from '../constants.js';
import { IssuerFailure } from '../enum.js';
import type { LoggingRepository } from './logging.repository.js';

const profileSchema = z.object({
  sub: z.string().min(1),
  email: z.string(),
  name: z.string(),
});

type OAuthProfile = z.infer<typeof profileSchema> & { roles: string[] };

type OAuthClient = { issuer: URL; clientId: string; clientSecret: string };

type Failure = { success: false; failure: IssuerFailure };

type AuthorizeResult = Failure | { success: true; url: string; state: string; nonce: string; codeVerifier: string };

type ProfileResult = Failure | { success: true; profile: OAuthProfile };

type AuthorizeOptions = { redirectUri: string; prompt?: LoginPrompt };

type ProfileOptions = { url: string; state: string; nonce: string; codeVerifier: string };

class IssuerUnavailableError extends Error {}

export class OAuthRepository {
  private discovered: { config: Configuration; expiresAt: number } | undefined;

  constructor(
    private client: OAuthClient,
    private logger: LoggingRepository,
  ) {}

  async authorize({ redirectUri, prompt }: AuthorizeOptions): Promise<AuthorizeResult> {
    try {
      const config = await this.getConfiguration();
      const state = randomState();
      const nonce = randomNonce();
      const codeVerifier = randomPKCECodeVerifier();
      const { href: url } = buildAuthorizationUrl(config, {
        redirect_uri: redirectUri,
        scope: Constants.OAuth.Scope,
        state,
        nonce,
        code_challenge: await calculatePKCECodeChallenge(codeVerifier),
        code_challenge_method: 'S256',
        ...(prompt && { prompt }),
      });

      return { success: true, url, state, nonce, codeVerifier };
    } catch (error) {
      return this.toFailure(error);
    }
  }

  async getProfile({ url, state, nonce, codeVerifier }: ProfileOptions): Promise<ProfileResult> {
    try {
      const config = await this.getConfiguration();
      const tokens = await authorizationCodeGrant(config, new URL(url), {
        expectedState: state,
        expectedNonce: nonce,
        pkceCodeVerifier: codeVerifier,
        idTokenExpected: true,
      });
      const subject = tokens.claims()?.sub ?? '';
      const claims = await fetchUserInfo(config, tokens.access_token, subject);

      return { success: true, profile: { ...profileSchema.parse(claims), roles: getRoleNames(claims) } };
    } catch (error) {
      return this.toFailure(error);
    }
  }

  async requireReachable() {
    await this.discover();
  }

  private toFailure(error: unknown): Failure {
    if (hasUnavailableCause(error)) {
      this.logger.error(error);
      return { success: false, failure: IssuerFailure.Unavailable };
    }

    this.logger.debug(`Sign-in rejected: ${error instanceof Error ? error.message : 'unknown error'}`);
    return { success: false, failure: IssuerFailure.Rejected };
  }

  private async getConfiguration() {
    if (this.discovered && Date.now() < this.discovered.expiresAt) {
      return this.discovered.config;
    }

    const config = await this.discover();
    this.discovered = { config, expiresAt: Date.now() + Constants.OAuth.DiscoveryMaxAgeMs };
    return config;
  }

  private discover() {
    const { issuer, clientId, clientSecret } = this.client;
    const execute =
      issuer.protocol === Constants.OAuth.InsecureProtocol
        ? [enableNonRepudiationChecks, allowInsecureRequests]
        : [enableNonRepudiationChecks];

    return discovery(issuer, clientId, undefined, ClientSecretPost(clientSecret), {
      execute,
      [customFetch]: fetchIssuer,
    });
  }
}

const getRoleNames = ({ role, roles }: Record<string, unknown>) => {
  const listed = typeof role === 'string' ? role.split(Constants.OAuth.RoleSeparator).map((name) => name.trim()) : [];
  const granted = Array.isArray(roles) ? roles.flat().filter((name) => typeof name === 'string') : [];

  return [...listed, ...granted];
};

const fetchIssuer: CustomFetch = async (url, options) => {
  const response = await reachIssuer(url, options);
  if (response.status >= Constants.Http.Status.ServerErrorMin) {
    throw new IssuerUnavailableError(`Issuer answered ${response.status}`);
  }

  return response;
};

const reachIssuer: CustomFetch = async (url, options) => {
  try {
    return await fetch(url, options);
  } catch (error) {
    throw new IssuerUnavailableError('Issuer unreachable', { cause: error });
  }
};

const hasUnavailableCause = (error: unknown): boolean => {
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    if (cause instanceof IssuerUnavailableError) {
      return true;
    }
  }

  return false;
};
