import { searchApiKeysQuery } from '#lib/queries/api-key.query.js';
import { queryClient } from '#lib/queries/client.js';
import type { PageLoad } from './$types.js';

export const load = (async ({ parent }) => {
  await parent();
  await queryClient.query(searchApiKeysQuery());
}) satisfies PageLoad;
