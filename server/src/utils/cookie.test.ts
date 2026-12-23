import { describe, expect, it } from 'vitest';
import { clearCookie, getCookie, serializeCookie } from './cookie.js';

const options = { name: '__Host-token', path: '/', maxAgeSeconds: 300 };
const figureSpace = '\u{2000}';
const noBreakSpace = '\u{A0}';
const ideographicSpace = '\u{3000}';
const byteOrderMark = '\u{FEFF}';
const lineSeparator = '\u{2028}';
const verticalTab = '\v';
const formFeed = '\f';

describe(serializeCookie.name, () => {
  it('writes a cookie only the server can read', () => {
    expect(serializeCookie(options, 'abc')).toBe(
      '__Host-token=abc; Path=/; Max-Age=300; HttpOnly; Secure; SameSite=Lax',
    );
  });
});

describe(clearCookie.name, () => {
  it('writes an empty cookie that expires at once', () => {
    expect(clearCookie(options)).toBe('__Host-token=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax');
  });
});

describe(getCookie.name, () => {
  it.each([
    ['the only cookie', 'token=abc', 'abc'],
    ['a cookie between others', 'a=1; token=abc; b=2', 'abc'],
    ['a value with an equals sign', 'token=abc==', 'abc=='],
    ['an empty value', 'token=', ''],
    ['the first of two', 'token=abc; token=def', 'abc'],
    ['a cookie after a pair without a value', 'token; token=abc', 'abc'],
    ['nothing for a longer name', '__Host-token=abc', undefined],
    ['nothing for another case', 'Token=abc', undefined],
  ])('reads %s', (_, cookie, value) => {
    expect(getCookie(new Headers({ cookie }), 'token')).toBe(value);
  });

  it.each([
    ['a figure space', figureSpace],
    ['a no-break space', noBreakSpace],
    ['an ideographic space', ideographicSpace],
    ['a byte order mark', byteOrderMark],
    ['a line separator', lineSeparator],
    ['a vertical tab', verticalTab],
    ['a form feed', formFeed],
  ])('skips a cookie whose name starts with %s', (_, prefix) => {
    expect(getCookie(new Headers({ cookie: `${prefix}token=planted; token=abc` }), 'token')).toBe('abc');
  });

  it('skips a cookie whose name ends with a figure space', () => {
    expect(getCookie(new Headers({ cookie: `token${figureSpace}=planted; token=abc` }), 'token')).toBe('abc');
  });

  it('reads a cookie after a tab', () => {
    expect(getCookie(new Headers({ cookie: 'a=1;\ttoken=abc' }), 'token')).toBe('abc');
  });

  it('reads nothing without a cookie header', () => {
    expect(getCookie(new Headers(), 'token')).toBeUndefined();
  });
});
