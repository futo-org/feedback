import { queryClient } from '#lib/queries/client.js';
import { searchProjectsQuery } from '#lib/queries/project.query.js';
import type { PageLoad } from './$types.js';

export const load = (async ({ parent }) => {
  await parent();
  await queryClient.query(searchProjectsQuery());
}) satisfies PageLoad;
