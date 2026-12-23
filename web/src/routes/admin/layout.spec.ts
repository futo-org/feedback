import { queryClient } from '#lib/queries/client.js';
import { UserRole } from '@futo-org/feedback-sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { load } from './+layout.js';

const user = { id: 'user-1', name: 'Sam Staff', email: 'staff@futo.org' };

const newEvent = (reply: () => Promise<Response>, href = '/admin/feedback') => {
  vi.stubGlobal('fetch', vi.fn(reply));

  return {
    url: new URL(href, 'https://feedback.futo.tech'),
    parent: async () => ({}),
  } as unknown as Parameters<typeof load>[0];
};

const signIn = (returnTo: string) => `/v1/auth/login?returnTo=${encodeURIComponent(returnTo)}`;

describe('admin layout load', () => {
  afterEach(() => {
    queryClient.clear();
    vi.unstubAllGlobals();
  });

  it('lets a signed in admin in', async () => {
    const event = newEvent(async () => Response.json({ user, role: UserRole.Admin }));

    await expect(load(event)).resolves.toEqual({ user });
  });

  it('sends a signed out visitor to sign in and back', async () => {
    const event = newEvent(
      async () => Response.json({ message: 'Unauthenticated' }, { status: 401 }),
      '/admin/feedback?status=closed',
    );

    await expect(load(event)).rejects.toMatchObject({
      status: 307,
      location: signIn('/admin/feedback?status=closed'),
    });
  });

  it('keeps the sign in on this site', async () => {
    const event = newEvent(
      async () => Response.json({ message: 'Unauthenticated' }, { status: 401 }),
      'https://feedback.futo.tech//evil.example/admin',
    );

    await expect(load(event)).rejects.toMatchObject({ location: signIn('/evil.example/admin') });
  });

  it.each([
    { title: 'a forbidden caller', reply: async () => Response.json({ message: 'Forbidden' }, { status: 403 }) },
    { title: 'an unknown role', reply: async () => Response.json({ user, role: 'viewer' }) },
  ])('refuses $title', async ({ reply }) => {
    await expect(load(newEvent(reply))).rejects.toMatchObject({
      status: 403,
      body: { message: 'This page is for admins only' },
    });
  });

  it.each([
    { title: 'a server error', reply: async () => new Response('oops', { status: 500 }), status: 500 },
    {
      title: 'an unreachable service',
      reply: async () => {
        throw new TypeError('Failed to fetch');
      },
      status: 503,
    },
  ])('reports $title while checking sign in', async ({ reply, status }) => {
    await expect(load(newEvent(reply))).rejects.toMatchObject({ status, body: { message: 'Unable to check sign in' } });
  });

  it('asks for the status once while browsing', async () => {
    const event = newEvent(async () => Response.json({ user, role: UserRole.Admin }));

    await load(event);
    await load(event);

    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
