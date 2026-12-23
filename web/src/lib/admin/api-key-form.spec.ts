import { Permission } from '@futo-org/feedback-sdk';
import { describe, expect, it } from 'vitest';
import { getApiKeyFormErrors, toApiKeyCreate, toApiKeyForm, toApiKeyUpdate } from './api-key-form.js';

const key = {
  id: 'key-1',
  name: 'Triage bot',
  permissions: [Permission.FeedbackRead, Permission.FeedbackUpdate],
  createdAt: '2026-12-01T10:00:00.000Z',
  createdBy: { id: 'staff-1', name: 'Avery Admin' },
};

describe('getApiKeyFormErrors', () => {
  it('accepts a named key with a permission', () => {
    expect(getApiKeyFormErrors({ name: 'Bot', permissions: [Permission.FeedbackRead] })).toEqual({});
  });

  it.each(['', ' '.repeat(3)])('requires a name for %j', (name) => {
    expect(getApiKeyFormErrors({ name, permissions: [Permission.FeedbackRead] })).toEqual({ name: 'Required' });
  });

  it('requires a permission', () => {
    expect(getApiKeyFormErrors({ name: 'Bot', permissions: [] })).toEqual({
      permissions: 'Choose at least one permission',
    });
  });

  it('limits the name length', () => {
    expect(getApiKeyFormErrors({ name: 'a'.repeat(101), permissions: [Permission.FeedbackRead] })).toEqual({
      name: 'At most 100 characters',
    });
  });
});

describe('toApiKeyCreate', () => {
  it('trims the name and orders permissions', () => {
    const form = {
      name: ' Bot ',
      permissions: [Permission.IpRead, Permission.ContactRead, Permission.FeedbackRead],
    };

    expect(toApiKeyCreate(form)).toEqual({
      name: 'Bot',
      permissions: [Permission.FeedbackRead, Permission.ContactRead, Permission.IpRead],
    });
  });

  it('creates nothing from an invalid form', () => {
    expect(toApiKeyCreate({ name: '', permissions: [Permission.FeedbackRead] })).toBeUndefined();
  });
});

describe('toApiKeyUpdate', () => {
  it('submits nothing for an unchanged form', () => {
    expect(toApiKeyUpdate(key, toApiKeyForm(key))).toEqual({});
  });

  it('ignores a reordered selection', () => {
    expect(toApiKeyUpdate(key, { name: key.name, permissions: [...key.permissions].reverse() })).toEqual({});
  });

  it.each([
    { title: 'name', form: { name: 'Sync bot ', permissions: key.permissions }, expected: { name: 'Sync bot' } },
    {
      title: 'permissions',
      form: { name: key.name, permissions: [Permission.ContactRead, Permission.FeedbackRead] },
      expected: { permissions: [Permission.FeedbackRead, Permission.ContactRead] },
    },
  ])('submits only the changed $title', ({ form, expected }) => {
    expect(toApiKeyUpdate(key, form)).toEqual(expected);
  });

  it('updates nothing from an invalid form', () => {
    expect(toApiKeyUpdate(key, { name: key.name, permissions: [] })).toBeUndefined();
  });
});
