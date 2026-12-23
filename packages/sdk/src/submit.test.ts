import { describe, expect, it } from 'vitest';
import { Category } from './enum.js';
import { submitRequestSchema } from './submit.js';

const newRequest = (overrides: Record<string, unknown> = {}) => ({
  project: 'immich',
  category: Category.Bug,
  description: 'The upload button does nothing.',
  ...overrides,
});

const pathsOf = (request: unknown) =>
  (submitRequestSchema.safeParse(request).error?.issues ?? []).map(({ path }) => path.join('.'));

describe('submitRequestSchema', () => {
  const typed = { kind: 'geocoding', data: {} };

  it.each([
    ['a correction with a kind', { category: 'correction', ...typed }],
    ['a kind with another category', typed],
    ['a kind without a description', { ...typed, description: null }],
  ])('accepts %s', (_, overrides) => {
    expect(pathsOf(newRequest(overrides))).toEqual([]);
  });

  it.each([
    ['a correction without a kind', { category: 'correction' }, ['kind']],
    ['no kind and no description', { description: undefined }, ['description']],
    ['a kind with a blank description', { ...typed, description: ' ' }, ['description']],
    ['diagnostics without a description', { kind: 'diagnostics', data: {}, description: null }, ['description']],
    ['a project that cannot be a key', { ...typed, project: { toString: 1 }, description: null }, ['project']],
    ['a kind that cannot be a key', { ...typed, kind: { toString: 1 }, description: null }, ['kind']],
    ['every missing field at once', { category: null, description: null }, ['category', 'description']],
  ])('refuses %s', (_, overrides, paths) => {
    expect(pathsOf(newRequest(overrides))).toEqual(paths);
  });

  it('checks the size of data before what is in it', () => {
    const data = [Infinity, 'x'.repeat(256 * 1024)];

    const { error } = submitRequestSchema.safeParse(newRequest({ ...typed, data }));

    expect(error?.issues.map(({ path, message }) => ({ path, message }))).toEqual([
      { path: ['data'], message: 'Expected at most 262144 bytes' },
    ]);
  });
});
