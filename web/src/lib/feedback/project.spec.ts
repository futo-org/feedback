import { projects } from '#test/fixtures.js';
import { describe, expect, it } from 'vitest';
import { findProjectId } from './project.js';

describe(findProjectId.name, () => {
  it('preselects a registered project', () => {
    expect(findProjectId(projects, new URLSearchParams('project=futo-notes'))).toBe('futo-notes');
  });

  it('ignores an unknown project', () => {
    expect(findProjectId(projects, new URLSearchParams('project=unknown'))).toBeNull();
  });

  it('preselects nothing without the parameter', () => {
    expect(findProjectId(projects, new URLSearchParams())).toBeNull();
  });
});
