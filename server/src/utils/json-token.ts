import { fromBase64Url, toBase64Url } from '@futo-org/feedback-sdk';

export const encodeJsonToken = (value: unknown) => toBase64Url(new TextEncoder().encode(JSON.stringify(value)));

export const decodeJsonToken = (token: string): unknown => {
  const bytes = fromBase64Url(token);
  if (!bytes) {
    return undefined;
  }

  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return undefined;
  }
};
