import { toBase64Url } from '@futo-org/feedback-sdk';
import { Constants } from '../constants.js';
import { toHex } from '../utils/hex.js';

export class CryptoRepository {
  randomToken() {
    return toBase64Url(crypto.getRandomValues(new Uint8Array(Constants.Crypto.TokenBytes)));
  }

  async hashSha256(value: string) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
    return toHex(new Uint8Array(digest));
  }
}
