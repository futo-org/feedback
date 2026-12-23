import { describe, expect, it } from 'vitest';
import { Category, Platform } from './enum.js';
import { toDefaultTitle } from './title.js';

const newSource = (overrides: Partial<Parameters<typeof toDefaultTitle>[0]> = {}) => ({
  category: Category.Bug,
  project: 'immich',
  platform: Platform.Web,
  ...overrides,
});

describe(toDefaultTitle.name, () => {
  it.each([
    ['names the category, the project and the platform', {}, 'Bug from immich-web'],
    ['leaves out a missing platform', { platform: null }, 'Bug from immich'],
    ['leaves out the platform "other"', { platform: Platform.Other }, 'Bug from immich'],
    ['calls the category "other" feedback', { category: Category.Other }, 'Feedback from immich-web'],
    [
      'spells out a longer category',
      { category: Category.Feature, project: 'futo-notes', platform: Platform.Android },
      'Feature request from futo-notes-android',
    ],
  ])('%s', (_, overrides, title) => {
    expect(toDefaultTitle(newSource(overrides))).toBe(title);
  });
});
