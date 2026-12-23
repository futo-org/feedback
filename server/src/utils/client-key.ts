import { isIPv6 } from 'node:net';
import { Constants } from '../constants.js';

const { GroupSeparator, GroupCount, PrefixGroupCount, PrefixSuffix, MappedPrefix, UnknownClientKey } =
  Constants.RateLimit;

export const toClientKey = (ip: string | null) => {
  if (ip === null) {
    return UnknownClientKey;
  }

  const groups = getIpv6Groups(ip);
  if (!groups) {
    return ip;
  }

  return getMappedIpv4(groups) ?? `${groups.slice(0, PrefixGroupCount).join(GroupSeparator)}${PrefixSuffix}`;
};

const getIpv6Groups = (ip: string) => {
  const url = isIPv6(ip) ? URL.parse(`http://[${ip}]`) : null;
  if (!url) {
    return;
  }

  const [head, tail] = url.hostname
    .slice(1, -1)
    .split('::')
    .map((part) => splitGroups(part));
  if (!tail) {
    return head;
  }

  return [...head, ...Array.from({ length: GroupCount - head.length - tail.length }, () => '0'), ...tail];
};

const splitGroups = (part: string) => (part === '' ? [] : part.split(GroupSeparator));

const getMappedIpv4 = (groups: string[]) => {
  if (groups.slice(0, -2).join(GroupSeparator) !== MappedPrefix) {
    return;
  }

  return groups
    .slice(-2)
    .map((group) => Number.parseInt(group, 16))
    .flatMap((value) => [value >> 8, value % 256])
    .join('.');
};
