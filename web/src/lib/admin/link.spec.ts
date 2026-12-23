import { describe, expect, it } from 'vitest';
import { toLinkParts } from './link.js';

const pullRequest = 'https://github.com/immich-app/immich/pull/123';

describe('toLinkParts', () => {
  it('links an address inside the text', () => {
    expect(toLinkParts(`Fixed in ${pullRequest}, out next week`)).toEqual([
      { text: 'Fixed in ' },
      { text: 'immich-app/immich#123', href: pullRequest },
      { text: ', out next week' },
    ]);
  });

  it('links every address and keeps the lines', () => {
    expect(toLinkParts(`${pullRequest}\nSame as\nhttps://github.com/immich-app/immich/issues/7`)).toEqual([
      { text: 'immich-app/immich#123', href: pullRequest },
      { text: '\nSame as\n' },
      { text: 'immich-app/immich#7', href: 'https://github.com/immich-app/immich/issues/7' },
    ]);
  });

  it.each(['.', ',', ';', ':', '!', '?', ')', ').', ']'])('leaves a closing %s out of the address', (ending) => {
    expect(toLinkParts(`See ${pullRequest}${ending}`)).toEqual([
      { text: 'See ' },
      { text: 'immich-app/immich#123', href: pullRequest },
      { text: ending },
    ]);
  });

  it.each([
    ['https://github.com/immich-app/immich/issues/123', 'immich-app/immich#123'],
    ['https://github.com/immich-app/immich/pull/123/files?w=1#diff', 'immich-app/immich#123'],
    [
      'https://github.com/immich-app/immich/commit/abcdef1234567890abcdef1234567890abcdef12',
      'immich-app/immich@abcdef1',
    ],
    ['https://github.com/immich-app/immich/issues/new', 'github.com/immich-app/immich/issues/new'],
    ['https://github.com/immich-app/immich/pull/12abc', 'github.com/immich-app/immich/pull/12abc'],
    ['https://github.com/immich-app/immich/commit/main', 'github.com/immich-app/immich/commit/main'],
    ['https://github.com/immich-app/immich', 'github.com/immich-app/immich'],
    ['https://github.com.evil.example/a/b/issues/1', 'github.com.evil.example/a/b/issues/1'],
    ['https://example.com/tickets/7?tab=notes', 'example.com/tickets/7'],
    ['http://localhost:3000/issues/1', 'localhost:3000/issues/1'],
  ])('shows %s as %s', (link, label) => {
    expect(toLinkParts(link)).toEqual([{ text: label, href: link }]);
  });

  it('links an address typed in capitals', () => {
    expect(toLinkParts('HTTPS://GitHub.com/immich-app/immich/pull/123')).toEqual([
      { text: 'immich-app/immich#123', href: pullRequest },
    ]);
  });

  it.each([
    '',
    'issue 123',
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'mailto:staff@futo.org',
    '//evil.example/path',
    'ftp://files.example/x',
    'https://',
    'https://[half',
  ])('keeps %j as text', (text) => {
    expect(toLinkParts(text)).toEqual(text === '' ? [] : [{ text }]);
  });
});
