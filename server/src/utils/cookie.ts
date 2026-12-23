import { Constants } from '../constants.js';

type CookieOptions = { name: string; path: string; maxAgeSeconds: number };

export const serializeCookie = ({ name, path, maxAgeSeconds }: CookieOptions, value: string) =>
  [`${name}=${value}`, `Path=${path}`, `Max-Age=${maxAgeSeconds}`, 'HttpOnly', 'Secure', 'SameSite=Lax'].join('; ');

export const clearCookie = (options: CookieOptions) => serializeCookie({ ...options, maxAgeSeconds: 0 }, '');

export const getCookie = (headers: Headers, name: string) => {
  for (const pair of (headers.get(Constants.Http.CookieHeader) ?? '').split(';')) {
    const separator = pair.indexOf('=');
    if (separator !== -1 && pair.slice(0, separator).replaceAll(Constants.Http.CookiePadding, '') === name) {
      return pair.slice(separator + 1).trim();
    }
  }
};
