import { loadProjectIds } from '#lib/admin/feedback-page.js';
import { readFeedbackPage, toFeedbackHref } from '#lib/admin/filter.js';
import { findOrNotFound } from '#lib/load.js';
import { queryClient } from '#lib/queries/client.js';
import { getFeedbackQuery } from '#lib/queries/feedback.query.js';
import type { PageLoad } from './$types.js';

export const load = (async ({ url, params, parent }) => {
  const projectIds = await loadProjectIds(parent);
  const { project } = await findOrNotFound(() => queryClient.query(getFeedbackQuery(params.id)));
  const { filter, cursors } = readFeedbackPage(url.searchParams, projectIds);
  const projectId = projectIds.includes(project) ? project : null;

  return { id: params.id, listHref: toFeedbackHref(filter, { projectId, cursors }) };
}) satisfies PageLoad;
