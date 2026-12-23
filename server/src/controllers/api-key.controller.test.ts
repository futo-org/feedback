import { type ApiKeyCreateResponseDto, type ApiKeyResponseDto, Permission } from '@futo-org/feedback-sdk';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectValidationError, isoUtcMillis, request, sha256Hex, uuidV7 } from '../test/helpers.js';
import {
  anonymous,
  type Caller,
  createApiKey,
  deleteApiKey,
  newApiKey,
  searchApiKeys,
  searchFeedback,
  signInAdmin,
  statusOf,
  updateApiKey,
  withKey,
} from '../test/triage.js';

const readApiKeys = async (caller: Caller) => {
  const response = await searchApiKeys(caller);
  return response.json();
};

const getApiKeyRows = async () => {
  const { results } = await env.DB.prepare('SELECT * FROM api_key').all<Record<string, unknown>>();
  return results;
};

describe('api keys', () => {
  let admin: Caller;

  beforeEach(async () => {
    await env.DB.prepare('DELETE FROM api_key').run();
    admin = await signInAdmin();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates a key, shows the secret once, and revokes it', async () => {
    const created = await createApiKey(admin, {
      name: '  Triage bot  ',
      permissions: [Permission.FeedbackRead, Permission.ContactRead],
    });

    expect(created.status).toBe(201);
    const key = await created.json<ApiKeyCreateResponseDto>();
    expect(key).toEqual({
      id: expect.stringMatching(uuidV7),
      name: 'Triage bot',
      permissions: [Permission.FeedbackRead, Permission.ContactRead],
      createdAt: expect.stringMatching(isoUtcMillis),
      createdBy: { id: expect.stringMatching(/^staff-/), name: 'Avery Admin' },
      secret: expect.stringMatching(/^fbk_[\w-]{43}$/),
    });
    const { secret, ...listed } = key;

    const keys = await searchApiKeys(admin);
    expect(keys.status).toBe(200);
    expect(await keys.json()).toEqual([listed]);
    expect(await getApiKeyRows()).toEqual([
      {
        id: key.id,
        name: 'Triage bot',
        key_hash: await sha256Hex(secret),
        permissions: JSON.stringify(key.permissions),
        created_at: key.createdAt,
        created_by_id: key.createdBy.id,
        created_by_name: 'Avery Admin',
      },
    ]);
    const caller = withKey(secret);
    expect(await statusOf(searchFeedback(caller))).toBe(200);

    const deleted = await deleteApiKey(admin, key.id);

    expect(deleted.status).toBe(204);
    expect(await deleted.text()).toBe('');
    const revoked = await searchFeedback(withKey(secret));
    expect(revoked.status).toBe(401);
    expect(await revoked.json()).toEqual({ message: 'Unauthenticated' });
    const remaining = await searchApiKeys(admin);
    expect(await remaining.json()).toEqual([]);
  });

  it.each([
    ['their name', { name: 'Riley Admin', email: 'riley@futo.org' }, 'Riley Admin'],
    ['their email without a name', { name: '', email: 'riley@futo.org' }, 'riley@futo.org'],
  ])('shows every admin who created a key by %s', async (_, profile, name) => {
    await newApiKey(await signInAdmin({ sub: 'staff-riley', ...profile }), [Permission.FeedbackRead]);

    expect(await readApiKeys(admin)).toEqual([expect.objectContaining({ createdBy: { id: 'staff-riley', name } })]);
  });

  it('keeps the creator when another admin edits a key', async () => {
    const riley = await signInAdmin({ sub: 'staff-riley', name: 'Riley Admin' });
    const { id } = await newApiKey(riley, [Permission.FeedbackRead]);

    const response = await updateApiKey(admin, id, { name: 'Renamed' });

    expect(await response.json()).toMatchObject({ createdBy: { id: 'staff-riley', name: 'Riley Admin' } });
  });

  it('gives every key its own secret', async () => {
    const first = await newApiKey(admin, [Permission.FeedbackRead]);
    const second = await newApiKey(admin, [Permission.FeedbackRead]);

    expect(first.secret).not.toBe(second.secret);
    expect(first.id).not.toBe(second.id);
  });

  it('lists only the key with the given id', async () => {
    const { secret: _, ...first } = await newApiKey(admin, [Permission.FeedbackRead]);
    await newApiKey(admin, [Permission.FeedbackRead]);

    const response = await searchApiKeys(admin, { id: first.id });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([first]);
  });

  it('lists nothing for an unknown id', async () => {
    await newApiKey(admin, [Permission.FeedbackRead]);

    const response = await searchApiKeys(admin, { id: 'missing' });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([]);
  });

  it('rejects an empty id', async () => {
    await expectValidationError(await searchApiKeys(admin, { id: '' }), 'id');
  });

  it('leaves other keys working when one is revoked', async () => {
    const revoked = await newApiKey(admin, [Permission.FeedbackRead]);
    const kept = await newApiKey(admin, [Permission.FeedbackRead]);

    await deleteApiKey(admin, revoked.id);

    const caller = withKey(kept.secret);

    expect(await statusOf(searchFeedback(caller))).toBe(200);
  });

  it('returns 404 for an unknown key', async () => {
    const response = await deleteApiKey(admin, 'missing');

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ message: 'API key not found' });
  });

  it('returns 404 for a key revoked twice', async () => {
    const { id } = await newApiKey(admin, [Permission.FeedbackRead]);
    await deleteApiKey(admin, id);

    expect(await statusOf(deleteApiKey(admin, id))).toBe(404);
  });

  it.each([
    [{ name: '', permissions: [Permission.FeedbackRead] }, 'name'],
    [{ name: ' '.repeat(3), permissions: [Permission.FeedbackRead] }, 'name'],
    [{ name: 'x'.repeat(101), permissions: [Permission.FeedbackRead] }, 'name'],
    [{ name: 'Bot', permissions: [] }, 'permissions'],
    [{ name: 'Bot', permissions: [Permission.FeedbackRead, Permission.FeedbackRead] }, 'permissions'],
    [{ name: 'Bot', permissions: ['feedback.delete'] }, 'permissions.0'],
    [{ name: 'Bot' }, 'permissions'],
    [{ name: 'Bot', permissions: [Permission.FeedbackRead], secret: 'mine' }, 'secret'],
  ])('rejects %o', async (body, path) => {
    await expectValidationError(await createApiKey(admin, body), path);
    expect(await getApiKeyRows()).toEqual([]);
  });

  it('accepts a name of 100 characters', async () => {
    const name = 'x'.repeat(100);

    expect(await newApiKey(admin, [Permission.FeedbackRead], name)).toMatchObject({ name });
  });

  it('rejects a body that is not JSON', async () => {
    const response = await request('/v1/api-keys', { method: 'POST', headers: admin, body: '{' });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ message: 'Invalid JSON' });
  });

  describe('update', () => {
    it('renames a key and keeps its permissions and secret', async () => {
      const key = await newApiKey(admin, [Permission.FeedbackRead], 'Old name');

      const response = await updateApiKey(admin, key.id, { name: '  New name  ' });

      expect(response.status).toBe(200);
      const updated = await response.json<ApiKeyResponseDto>();
      expect(updated).toEqual({
        id: key.id,
        name: 'New name',
        permissions: [Permission.FeedbackRead],
        createdAt: key.createdAt,
        createdBy: key.createdBy,
      });
      expect(await readApiKeys(admin)).toEqual([updated]);
      const caller = withKey(key.secret);
      expect(await statusOf(searchFeedback(caller))).toBe(200);
    });

    it('refuses a key on its next request after it loses a permission', async () => {
      const key = await newApiKey(admin, [Permission.FeedbackRead, Permission.ContactRead]);
      const caller = withKey(key.secret);
      expect(await statusOf(searchFeedback(caller))).toBe(200);

      await updateApiKey(admin, key.id, { permissions: [Permission.ContactRead] });

      const response = await searchFeedback(caller);
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ message: 'Forbidden' });
    });

    it('allows a key on its next request after it gains a permission', async () => {
      const key = await newApiKey(admin, [Permission.ContactRead]);
      const caller = withKey(key.secret);
      expect(await statusOf(searchFeedback(caller))).toBe(403);

      const response = await updateApiKey(admin, key.id, { permissions: [Permission.FeedbackRead] });

      expect(await response.json()).toMatchObject({ name: 'Triage bot', permissions: [Permission.FeedbackRead] });
      expect(await statusOf(searchFeedback(caller))).toBe(200);
    });

    it('never returns the secret or its hash', async () => {
      const key = await newApiKey(admin, [Permission.FeedbackRead]);

      const response = await updateApiKey(admin, key.id, { name: 'Renamed', permissions: [Permission.ContactRead] });

      const text = await response.text();
      expect(Object.keys(JSON.parse(text)).toSorted()).toEqual(['createdAt', 'createdBy', 'id', 'name', 'permissions']);
      expect(text).not.toContain(key.secret);
      expect(text).not.toContain(await sha256Hex(key.secret));
    });

    it('returns the key unchanged for an empty body', async () => {
      const key = await newApiKey(admin, [Permission.FeedbackRead], 'Kept');

      const response = await updateApiKey(admin, key.id, {});

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        id: key.id,
        name: 'Kept',
        permissions: [Permission.FeedbackRead],
        createdAt: key.createdAt,
        createdBy: key.createdBy,
      });
    });

    it('returns 404 for an unknown key', async () => {
      const response = await updateApiKey(admin, 'missing', { name: 'Renamed' });

      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ message: 'API key not found' });
    });

    it('returns 404 for a revoked key', async () => {
      const { id } = await newApiKey(admin, [Permission.FeedbackRead]);
      await deleteApiKey(admin, id);

      expect(await statusOf(updateApiKey(admin, id, { name: 'Renamed' }))).toBe(404);
    });

    it.each([
      [{ name: '' }, 'name'],
      [{ name: ' '.repeat(3) }, 'name'],
      [{ name: 'x'.repeat(101) }, 'name'],
      [{ name: null }, 'name'],
      [{ permissions: [] }, 'permissions'],
      [{ permissions: [Permission.FeedbackRead, Permission.FeedbackRead] }, 'permissions'],
      [{ permissions: ['feedback.delete'] }, 'permissions.0'],
      [{ secret: 'mine' }, 'secret'],
    ])('rejects %o', async (body, path) => {
      const key = await newApiKey(admin, [Permission.FeedbackRead], 'Kept');

      await expectValidationError(await updateApiKey(admin, key.id, body), path);
      expect(await readApiKeys(admin)).toEqual([
        {
          id: key.id,
          name: 'Kept',
          permissions: [Permission.FeedbackRead],
          createdAt: key.createdAt,
          createdBy: key.createdBy,
        },
      ]);
    });

    it('rejects a body that is not JSON', async () => {
      const { id } = await newApiKey(admin, [Permission.FeedbackRead]);

      const response = await request(`/v1/api-keys/${id}`, { method: 'PATCH', headers: admin, body: '{' });

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ message: 'Invalid JSON' });
    });
  });

  describe('rate limit', () => {
    const search120Times = (caller: Caller) =>
      Promise.all(Array.from({ length: 120 }, () => statusOf(searchFeedback(caller, { limit: '1' }))));

    it('limits one key to 120 requests a minute', async () => {
      const { secret } = await newApiKey(admin, [Permission.FeedbackRead]);
      const { secret: otherSecret } = await newApiKey(admin, [Permission.FeedbackRead]);
      const otherCaller = withKey(otherSecret);
      const statuses = await search120Times(withKey(secret));
      expect(new Set(statuses)).toEqual(new Set([200]));

      const response = await searchFeedback(withKey(secret));

      expect(response.status).toBe(429);
      expect(await response.json()).toEqual({ message: 'Too many requests' });
      expect(await statusOf(searchFeedback(otherCaller))).toBe(200);
    });

    it('does not limit staff', async () => {
      await search120Times(admin);

      expect(await statusOf(searchFeedback(admin))).toBe(200);
    });
  });

  describe('access', () => {
    const routes = [
      { name: 'searchApiKeys', send: (caller: Caller) => searchApiKeys(caller), success: 200 },
      {
        name: 'createApiKey',
        send: (caller: Caller) => createApiKey(caller, { name: 'Bot', permissions: [Permission.FeedbackRead] }),
        success: 201,
      },
      {
        name: 'deleteApiKey',
        send: async (caller: Caller, adminCaller: Caller) => {
          const { id } = await newApiKey(adminCaller, [Permission.FeedbackRead], 'Doomed');
          return deleteApiKey(caller, id);
        },
        success: 204,
      },
      {
        name: 'updateApiKey',
        send: async (caller: Caller, adminCaller: Caller) => {
          const { id } = await newApiKey(adminCaller, [Permission.FeedbackRead], 'Renamed');
          return updateApiKey(caller, id, { name: 'Renamed again' });
        },
        success: 200,
      },
      {
        name: 'getAuthStatus',
        send: (caller: Caller) => request('/v1/auth/status', { headers: caller }),
        success: 200,
      },
    ];

    describe.each(routes)('$name', ({ send, success }) => {
      it('rejects a caller without credentials', async () => {
        const response = await send(anonymous, admin);

        expect(response.status).toBe(401);
        expect(await response.json()).toEqual({ message: 'Unauthenticated' });
      });

      it('rejects an unknown key', async () => {
        const caller = withKey('fbk_unknown');
        expect(await statusOf(send(caller, admin))).toBe(401);
      });

      it('rejects a revoked key', async () => {
        const key = await newApiKey(admin, Object.values(Permission));
        await deleteApiKey(admin, key.id);

        const caller = withKey(key.secret);

        expect(await statusOf(send(caller, admin))).toBe(401);
      });

      it('rejects a key with every permission', async () => {
        const { secret } = await newApiKey(admin, Object.values(Permission));

        const response = await send(withKey(secret), admin);

        expect(response.status).toBe(403);
        expect(await response.json()).toEqual({ message: 'Forbidden' });
      });

      it('allows a signed-in admin', async () => {
        expect(await statusOf(send(admin, admin))).toBe(success);
      });
    });
  });
});
