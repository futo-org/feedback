import { describe, expect, it } from 'vitest';
import { toLine } from './line-protocol.js';

const identity = { project: 'feedback', env: 'prod', cluster: 'feedback', provider: 'cloudflare', region: 'world' };
const identityTags = 'project=feedback,env=prod,cluster=feedback,provider=cloudflare,region=world';

const newSample = (tags: Record<string, string>) => ({
  measurement: 'feedback_http',
  field: 'response',
  tags,
  value: 1,
});

describe('toLine', () => {
  it('writes the tags, then the identity labels, without a timestamp', () => {
    expect(toLine(newSample({ method: 'GET', status: '200' }), identity)).toBe(
      `feedback_http,method=GET,status=200,${identityTags} response=1`,
    );
  });

  it.each([
    ['a space', 'a b', String.raw`a\ b`],
    ['a comma', 'a,b', String.raw`a\,b`],
    ['an equals sign', 'a=b', String.raw`a\=b`],
    ['a backslash', String.raw`a\b`, String.raw`a\\b`],
    ['a trailing backslash', 'a\\', 'a\\\\'],
    ['an escaped comma', String.raw`a\,b`, String.raw`a\\\,b`],
    ['a line break', 'a\r\nb', String.raw`a\ b`],
  ])('escapes %s in a tag value', (_, value, escaped) => {
    expect(toLine(newSample({ tag: value }), identity)).toBe(`feedback_http,tag=${escaped},${identityTags} response=1`);
  });

  it('escapes the tag key', () => {
    expect(toLine(newSample({ 'a b,c=d\\': 'x' }), identity)).toBe(
      String.raw`feedback_http,a\ b\,c\=d\\=x,${identityTags} response=1`,
    );
  });

  it('escapes the measurement and the field', () => {
    const sample = { measurement: 'a b,c\\', field: 'd e=f', tags: {}, value: 1 };

    expect(toLine(sample, identity)).toBe(String.raw`a\ b\,c\\,${identityTags} d\ e\=f=1`);
  });

  it.each([
    ['plain', 'x'.repeat(300), 'x'.repeat(256)],
    ['escaped', '\\'.repeat(300), '\\'.repeat(512)],
  ])('caps a long %s value at 256 characters before escaping', (_, value, written) => {
    expect(toLine(newSample({ tag: value }), identity)).toBe(`feedback_http,tag=${written},${identityTags} response=1`);
  });

  it('leaves out an empty tag', () => {
    expect(toLine(newSample({ tag: '' }), identity)).toBe(`feedback_http,${identityTags} response=1`);
  });

  it('lets no tag shadow an identity label', () => {
    const line = toLine(newSample({ project: 'other', region: 'moon' }), identity);

    expect(new Set(line.split(' ', 1)[0].split(','))).toEqual(new Set(['feedback_http', ...identityTags.split(',')]));
  });
});
