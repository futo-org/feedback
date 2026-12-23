import { describe, expect, it } from 'vitest';
import { newDiagnosticsData } from '../test/stubs.js';
import { findKind } from './index.js';

const sut = findKind('immich', 'diagnostics')!;

const issuesOf = (data: unknown) =>
  (sut.schema.safeParse(data).error?.issues ?? []).map(({ code, path }) => [code, path.join('.')]);

describe('immich/diagnostics', () => {
  describe('schema', () => {
    it.each([
      ['what Immich sends', {}],
      ['a server that reports no build or commit', { build: null, commit: null }],
      ['a zoomed window', { viewport: { width: 1309, height: 818, pixelRatio: 1.100000023841858 } }],
      ['a user agent of 500 characters', { userAgent: 'x'.repeat(500) }],
      ['an error', { error: { message: 'Not found', code: '404', stack: 'Error: Not found\n    at load' } }],
      ['an error without a code or stack', { error: { message: 'Not found', code: null, stack: null } }],
      ['no error', { error: null }],
    ])('accepts %s', (_, overrides) => {
      expect(issuesOf(newDiagnosticsData(overrides))).toEqual([]);
    });

    it.each([
      ['another version', { version: 2 }, 'invalid_value', 'version'],
      ['an unknown key', { url: 'https://photos.example.com' }, 'unrecognized_keys', ''],
      ['an empty page', { page: '' }, 'too_small', 'page'],
      ['a page over 200 characters', { page: 'x'.repeat(201) }, 'too_big', 'page'],
      ['a build over 100 characters', { build: 'x'.repeat(101) }, 'too_big', 'build'],
      ['a commit over 100 characters', { commit: 'x'.repeat(101) }, 'too_big', 'commit'],
      ['a user agent over 500 characters', { userAgent: 'x'.repeat(501) }, 'too_big', 'userAgent'],
      ['a language over 35 characters', { language: 'x'.repeat(36) }, 'too_big', 'language'],
      ['an unknown theme', { theme: 'system' }, 'invalid_value', 'theme'],
      ['an error without a message', { error: { message: '', code: null, stack: null } }, 'too_small', 'error.message'],
      [
        'an error message over 1000 characters',
        { error: { message: 'x'.repeat(1001), code: null, stack: null } },
        'too_big',
        'error.message',
      ],
      [
        'an error code over 20 characters',
        { error: { message: 'Not found', code: 'x'.repeat(21), stack: null } },
        'too_big',
        'error.code',
      ],
      [
        'a stack over 5000 characters',
        { error: { message: 'Not found', code: null, stack: 'x'.repeat(5001) } },
        'too_big',
        'error.stack',
      ],
      ['half a pixel', { viewport: { width: 1440.5, height: 900, pixelRatio: 2 } }, 'invalid_type', 'viewport.width'],
    ])('refuses %s', (_, overrides, code, path) => {
      expect(issuesOf(newDiagnosticsData(overrides))).toEqual([[code, path]]);
    });
  });

  it('summarizes every value in words and compares nothing', () => {
    const viewport = { width: 1309, height: 818, pixelRatio: 1.100000023841858 };

    expect(sut.summarize(newDiagnosticsData({ viewport, commit: null }))).toEqual({
      comparison: [],
      rows: [
        { label: 'Page', value: '/(user)/photos/[[assetId=id]]' },
        { label: 'Browser', value: 'Mozilla/5.0 (X11; Linux x86_64; rv:152.0) Gecko/20100101 Firefox/152.0' },
        { label: 'Window size', value: '1309 × 818, pixel ratio 1.1' },
        { label: 'Language', value: 'en' },
        { label: 'Theme', value: 'Dark' },
        { label: 'HTTPS', value: 'Yes' },
        { label: 'Installed app', value: 'No' },
        { label: 'Build', value: '12345678' },
        { label: 'Commit', value: null },
      ],
    });
  });

  it.each([
    ['a code', { message: 'Not found', code: '404', stack: null }, 'Not found (404)'],
    ['no code', { message: 'Not found', code: null, stack: null }, 'Not found'],
  ])('starts with an error that has %s', (_, error, value) => {
    expect(sut.summarize(newDiagnosticsData({ error }))?.rows[0]).toEqual({ label: 'Error', value });
  });

  it('ends with the stack trace', () => {
    const stack = 'Error: Not found\n    at load';

    const rows = sut.summarize(newDiagnosticsData({ error: { message: 'Not found', code: '404', stack } }))?.rows;

    expect(rows?.at(-1)).toEqual({ label: 'Stack trace', value: stack });
  });
});
