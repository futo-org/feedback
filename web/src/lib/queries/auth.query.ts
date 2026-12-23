import { api } from '#lib/queries/api.js';
import { asMutation } from '#lib/queries/client.js';
import { QueryKeys } from '#lib/queries/query-keys.js';
import { queryOptions } from '@tanstack/svelte-query';

export const getAuthStatusQuery = () =>
  queryOptions({
    queryKey: QueryKeys.authStatus(),
    queryFn: ({ signal }) => api.getAuthStatus({ signal }),
  });

export const logoutMutation = () => asMutation(api.logout, { meta: { error: { toast: 'Unable to sign out' } } });
