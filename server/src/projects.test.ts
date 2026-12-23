import { defineKind, kindDefinitions } from '@futo-org/feedback-sdk';
import { describe, expect, it } from 'vitest';
import { z, ZodError } from 'zod';
import registry from '../../projects.json' with { type: 'json' };
import { loadProjects } from './projects.js';

const policyUrl = 'https://example.com/privacy';
const project = (overrides: Record<string, unknown> = {}) => ({
  id: 'example',
  name: 'Example',
  policyUrl,
  ...overrides,
});
const kind = (overrides: Record<string, unknown> = {}) => ({ id: 'datetime', name: 'Date and time', ...overrides });
const definition = defineKind({
  schema: z.strictObject({}),
  describe: () => 'Actual: nothing.',
  summarize: () => ({ comparison: [], rows: [] }),
});

const repositoryPath = ['projects', 0, 'repository'];

const rejection = (path: PropertyKey[]) =>
  expect.objectContaining({ issues: [expect.objectContaining({ path })] }) as unknown as ZodError;

describe('projects.json', () => {
  it('passes the validator the worker runs', () => {
    expect(() => loadProjects(registry, kindDefinitions)).not.toThrow();
  });

  it('lists reverse geocoding for immich', () => {
    const [immich] = loadProjects(registry, kindDefinitions);

    expect(immich.kinds.map(({ id, name }) => [id, name])).toContainEqual(['geocoding', 'Reverse geocoding']);
  });
});

describe(loadProjects.name, () => {
  it('returns the projects in registry order', () => {
    expect(loadProjects({ projects: [project({ id: 'second' }), project({ id: 'first' })] }, {})).toEqual([
      { id: 'second', name: 'Example', policyUrl, repository: null, kinds: [] },
      { id: 'first', name: 'Example', policyUrl, repository: null, kinds: [] },
    ]);
  });

  it('attaches each kind its definition', () => {
    const [loaded] = loadProjects({ projects: [project({ kinds: [kind()] })] }, { example: { datetime: definition } });

    expect(loaded.kinds).toEqual([{ id: 'datetime', name: 'Date and time', definition }]);
  });

  it('allows two projects to list the same kind id', () => {
    const definitions = { first: { datetime: definition }, second: { datetime: definition } };

    const loaded = loadProjects(
      { projects: [project({ id: 'first', kinds: [kind()] }), project({ id: 'second', kinds: [kind()] })] },
      definitions,
    );

    expect(loaded.map(({ kinds }) => kinds.map(({ id }) => id))).toEqual([['datetime'], ['datetime']]);
  });

  it.each([
    ['an empty list', { projects: [] }, ['projects']],
    ['a missing list', {}, ['projects']],
    ['an unknown top-level key', { projects: [project()], other: true }, []],
    ['a duplicate id', { projects: [project(), project()] }, ['projects', 1, 'id']],
    ['an uppercase id', { projects: [project({ id: 'Example' })] }, ['projects', 0, 'id']],
    ['a one-letter id', { projects: [project({ id: 'e' })] }, ['projects', 0, 'id']],
    ['an id starting with a digit', { projects: [project({ id: '1example' })] }, ['projects', 0, 'id']],
    ['an id with a trailing newline', { projects: [project({ id: 'example\n' })] }, ['projects', 0, 'id']],
    ['an id over 32 characters', { projects: [project({ id: `e${'x'.repeat(32)}` })] }, ['projects', 0, 'id']],
    ['an empty name', { projects: [project({ name: '' })] }, ['projects', 0, 'name']],
    ['a blank name', { projects: [project({ name: '  ' })] }, ['projects', 0, 'name']],
    ['a repository without an owner', { projects: [project({ repository: 'immich' })] }, repositoryPath],
    ['a repository address', { projects: [project({ repository: 'https://github.com/a/b' })] }, repositoryPath],
    ['a repository with a query', { projects: [project({ repository: 'a/b?c=d' })] }, repositoryPath],
    ['a repository that climbs up', { projects: [project({ repository: 'a/..' })] }, repositoryPath],
    ['a missing policy', { projects: [project({ policyUrl: undefined })] }, ['projects', 0, 'policyUrl']],
    [
      'a policy that is not https',
      { projects: [project({ policyUrl: 'javascript:alert(1)' })] },
      ['projects', 0, 'policyUrl'],
    ],
    ['an unknown project key', { projects: [project({ slug: 'example' })] }, ['projects', 0]],
    ['a kind id that is not a slug', { projects: [project({ kinds: [kind({ id: 'Date' })] })] }, kindPath('id')],
    ['an empty kind name', { projects: [project({ kinds: [kind({ name: '' })] })] }, kindPath('name')],
    ['an unknown kind key', { projects: [project({ kinds: [kind({ schema: 'x' })] })] }, kindPath()],
  ])('rejects %s', (_, input, path) => {
    expect(() => loadProjects(input, {})).toThrow(ZodError);
    expect(() => loadProjects(input, {})).toThrow(rejection(path));
  });

  it('rejects a duplicate kind id in one project', () => {
    const input = { projects: [project({ kinds: [kind(), kind()] })] };

    expect(() => loadProjects(input, { example: { datetime: definition } })).toThrow(
      rejection(['projects', 0, 'kinds', 1, 'id']),
    );
  });

  it('rejects a listed kind that is not in code', () => {
    const input = { projects: [project({ kinds: [kind()] })] };

    expect(() => loadProjects(input, {})).toThrow(rejection(['projects', 0, 'kinds', 0, 'id']));
  });

  it('rejects a kind in code that no project lists', () => {
    const input = { projects: [project()] };

    expect(() => loadProjects(input, { example: { datetime: definition } })).toThrow(rejection(['projects']));
  });
});

function kindPath(key?: string) {
  return key ? ['projects', 0, 'kinds', 0, key] : ['projects', 0, 'kinds', 0];
}
