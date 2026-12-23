import { clientIpSchema } from '@futo-org/feedback-sdk';
import { Constants } from '../constants.js';

export const getClientIp = (headers: Headers) =>
  clientIpSchema.safeParse(headers.get(Constants.Http.ClientIpHeader)).data ?? null;
