import { Constants } from '#lib/constants.js';
import { api } from '#lib/queries/api.js';
import { asMutation, queryClient } from '#lib/queries/client.js';
import { QueryKeys } from '#lib/queries/query-keys.js';
import { queryOptions } from '@tanstack/svelte-query';

const invalidateApiKeys = () => queryClient.invalidateQueries({ queryKey: QueryKeys.apiKeys() });

export const searchApiKeysQuery = () =>
  queryOptions({
    queryKey: QueryKeys.apiKeys(),
    queryFn: ({ signal }) => api.searchApiKeys({}, { signal }),
    staleTime: Constants.Admin.FreshMs,
  });

export const createApiKeyMutation = () =>
  asMutation(api.createApiKey, {
    onSuccess: invalidateApiKeys,
    meta: { error: { toast: 'Unable to create the key' } },
  });

export const updateApiKeyMutation = () =>
  asMutation(api.updateApiKey, {
    onSuccess: invalidateApiKeys,
    meta: { success: { toast: 'Key updated' }, error: { toast: 'Unable to update the key' } },
  });

export const deleteApiKeyMutation = () =>
  asMutation(api.deleteApiKey, {
    onSuccess: invalidateApiKeys,
    meta: { success: { toast: 'Key deleted' }, error: { toast: 'Unable to delete the key' } },
  });
