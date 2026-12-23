import { toBase64Url } from '@futo-org/feedback-sdk';
import { newSigningKey, signJwt } from './jwt.js';

const IssuerStub = {
  Url: 'https://staff.idp.test/staff',
  ClientId: 'feedback',
  ClientSecret: 'feedback-local-secret',
};

export type IdentityProfile = { sub: string; email: string; name: string; [claim: string]: unknown };

type IssuerOptions = { url?: string };

const signingKey = newSigningKey('key-1');

export const newIssuer = async ({ url = IssuerStub.Url }: IssuerOptions = {}) => {
  type Grant = { profile: IdentityProfile; nonce: string; redirectUri: string; codeChallenge: string };

  const key = await signingKey;
  const grants = new Map<string, Grant>();
  const accessTokens = new Map<string, IdentityProfile>();
  let codes = 0;

  const challengeOf = async (verifier: string) =>
    toBase64Url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));

  const handleToken = async (request: Request) => {
    const form = await request.formData();
    const code = String(form.get('code'));
    const grant = grants.get(code);
    const isValid =
      grant !== undefined &&
      form.get('grant_type') === 'authorization_code' &&
      form.get('client_id') === IssuerStub.ClientId &&
      form.get('client_secret') === IssuerStub.ClientSecret &&
      form.get('redirect_uri') === grant.redirectUri &&
      (await challengeOf(String(form.get('code_verifier')))) === grant.codeChallenge;
    grants.delete(code);
    if (!isValid) {
      return Response.json({ error: 'invalid_grant' }, { status: 400 });
    }

    const accessToken = `access-${crypto.randomUUID()}`;
    accessTokens.set(accessToken, grant.profile);
    const now = Math.floor(Date.now() / 1000);
    const idToken = await signJwt(key, {
      iss: url,
      aud: IssuerStub.ClientId,
      sub: grant.profile.sub,
      nonce: grant.nonce,
      iat: now,
      exp: now + 300,
    });

    return Response.json({ access_token: accessToken, token_type: 'Bearer', id_token: idToken });
  };

  const handleUserinfo = (request: Request) => {
    const profile = accessTokens.get(request.headers.get('authorization')?.replace('Bearer ', '') ?? '');
    if (!profile) {
      return Response.json({ error: 'invalid_token' }, { status: 401 });
    }

    return Response.json(profile);
  };

  const handle = (request: Request) => {
    switch (`${request.method} ${request.url}`) {
      case `GET ${url}/.well-known/openid-configuration`: {
        return Response.json({
          issuer: url,
          authorization_endpoint: `${url}/authorize`,
          token_endpoint: `${url}/token`,
          userinfo_endpoint: `${url}/userinfo`,
          jwks_uri: `${url}/jwks`,
          response_types_supported: ['code'],
          subject_types_supported: ['public'],
          id_token_signing_alg_values_supported: ['RS256'],
          code_challenge_methods_supported: ['S256'],
        });
      }

      case `GET ${url}/jwks`: {
        return Response.json({ keys: [key.jwk] });
      }

      case `POST ${url}/token`: {
        return handleToken(request);
      }

      case `GET ${url}/userinfo`: {
        return handleUserinfo(request);
      }
    }
  };

  const authorize = (authorizationUrl: string, profile: IdentityProfile, overrides: Partial<Grant> = {}) => {
    const { searchParams } = new URL(authorizationUrl);
    codes += 1;
    const code = `code-${codes}`;
    grants.set(code, {
      profile,
      nonce: searchParams.get('nonce') ?? '',
      redirectUri: searchParams.get('redirect_uri') ?? '',
      codeChallenge: searchParams.get('code_challenge') ?? '',
      ...overrides,
    });

    return { code, state: searchParams.get('state') ?? '', redirectUri: searchParams.get('redirect_uri') ?? '' };
  };

  return { url, handle, authorize };
};

export type Issuer = Awaited<ReturnType<typeof newIssuer>>;
