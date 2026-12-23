import { toBase64Url } from '@futo-org/feedback-sdk';
import { encodeJsonToken } from '../utils/json-token.js';

type SigningKey = { kid: string; privateKey: CryptoKey; jwk: JsonWebKey & { kid: string } };

export const newSigningKey = async (kid: string): Promise<SigningKey> => {
  const algorithm = {
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: 'SHA-256',
  };
  const { privateKey, publicKey } = (await crypto.subtle.generateKey(algorithm, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey('jwk', publicKey)) as JsonWebKey;

  return { kid, privateKey, jwk: { ...jwk, kid, alg: 'RS256', use: 'sig' } };
};

export const signJwt = async (key: SigningKey, claims: Record<string, unknown>) => {
  const content = `${encodeJsonToken({ alg: 'RS256', typ: 'JWT', kid: key.kid })}.${encodeJsonToken(claims)}`;
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key.privateKey, new TextEncoder().encode(content));

  return `${content}.${toBase64Url(signature)}`;
};
