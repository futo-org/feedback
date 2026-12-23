import { describe, expect, it } from 'vitest';
import { getClientIp } from './client-ip.js';

describe(getClientIp.name, () => {
  it.each([
    ['an IPv4 address', '203.0.113.7'],
    ['an IPv6 address', '2001:db8::7'],
    ['an IPv4 address mapped to IPv6', '::ffff:203.0.113.7'],
  ])('reads %s', (_, ip) => {
    expect(getClientIp(new Headers({ 'CF-Connecting-IP': ip }))).toBe(ip);
  });

  it.each([
    ['text that is no address', 'unknown'],
    ['two addresses', '203.0.113.7, 198.51.100.7'],
    ['an address with a zone', 'fe80::1%eth0'],
    ['an empty header', ''],
  ])('reads nothing from %s', (_, ip) => {
    expect(getClientIp(new Headers({ 'CF-Connecting-IP': ip }))).toBeNull();
  });

  it('reads nothing without the header', () => {
    expect(getClientIp(new Headers())).toBeNull();
  });
});
