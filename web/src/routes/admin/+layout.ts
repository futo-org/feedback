import { checkAdminAccess } from '#lib/admin/access.js';
import { Constants } from '#lib/constants.js';
import { AccessKind } from '#lib/enums.js';
import { getAuthStatusQuery } from '#lib/queries/auth.query.js';
import { queryClient } from '#lib/queries/client.js';
import { error, redirect } from '@sveltejs/kit';
import type { LayoutLoad } from './$types.js';

export const load = (async ({ url, parent }) => {
  await parent();
  const access = await checkAdminAccess(() => queryClient.query(getAuthStatusQuery()), url);
  if (access.kind === AccessKind.SignIn) {
    redirect(Constants.Http.TemporaryRedirect, access.href);
  }

  if (access.kind === AccessKind.Forbidden) {
    error(Constants.Http.Forbidden, 'This page is for admins only');
  }

  if (access.kind === AccessKind.Failed) {
    error(access.status, 'Unable to check sign in');
  }

  return { user: access.user };
}) satisfies LayoutLoad;
