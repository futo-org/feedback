import { z } from 'zod';
import { Constants } from '../constants.js';
import { Verification } from '../enum.js';
import type { LoggingRepository } from './logging.repository.js';

const siteverifyResponseSchema = z.object({ success: z.boolean() });

type VerifyOptions = { token: string; remoteIp: string | null };

export class TurnstileRepository {
  constructor(
    private secretKey: string,
    private logger: LoggingRepository,
  ) {}

  async verify(options: VerifyOptions): Promise<Verification> {
    try {
      const response = await this.post(options);
      if (response.status >= Constants.Http.Status.ServerErrorMin) {
        this.logger.error(`Turnstile siteverify answered ${response.status}`);
        return Verification.Unavailable;
      }

      const { success } = siteverifyResponseSchema.parse(await response.json());
      return success ? Verification.Verified : Verification.Rejected;
    } catch (error) {
      this.logger.error(error);
      return Verification.Unavailable;
    }
  }

  private post({ token, remoteIp }: VerifyOptions) {
    const form = new URLSearchParams({ secret: this.secretKey, response: token });
    if (remoteIp) {
      form.set('remoteip', remoteIp);
    }

    return fetch(Constants.Turnstile.SiteverifyUrl, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(Constants.Turnstile.TimeoutMs),
    });
  }
}
