import { describe, expect, it } from 'vitest';
import { toClientKey } from './client-key.js';

describe(toClientKey.name, () => {
  it.each([
    ['an IPv4 address', '203.0.113.7', '203.0.113.7'],
    ['an IPv6 address', '2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64'],
    ['a compressed IPv6 address', '2001:db8::1', '2001:db8:0:0::/64'],
    ['an uppercase, zero-padded IPv6 address', '2001:0DB8:0001:0002::ABCD', '2001:db8:1:2::/64'],
    ['zeros inside the prefix', '2001:db8:0:2::1', '2001:db8:0:2::/64'],
    ['a prefix that ends the address', '2001:db8:1:2::', '2001:db8:1:2::/64'],
    ['the loopback address', '::1', '0:0:0:0::/64'],
    ['an IPv4-mapped address', '::ffff:203.0.113.7', '203.0.113.7'],
    ['an IPv4-mapped address in hex', '::ffff:cb00:7107', '203.0.113.7'],
    ['no address', null, 'unknown'],
  ])('keys %s', (_, ip, key) => {
    expect(toClientKey(ip)).toBe(key);
  });

  it.each(['', 'not-an-ip', '2001:db8', '2001:db8:::1', '1:2:3:4:5:6:7:8:9', 'fe80::1%eth0', '::1]/path', '999.1.1.1'])(
    'keeps the malformed value %j',
    (ip) => {
      expect(toClientKey(ip)).toBe(ip);
    },
  );
});
