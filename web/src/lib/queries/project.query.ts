import { Constants } from '#lib/constants.js';
import { api } from '#lib/queries/api.js';
import { QueryKeys } from '#lib/queries/query-keys.js';
import { queryOptions } from '@tanstack/svelte-query';

export const searchProjectsQuery = () =>
  queryOptions({
    queryKey: QueryKeys.projects(),
    queryFn: ({ signal }) => api.searchProjects({}, { signal }),
    staleTime: Constants.Admin.FreshMs,
  });
