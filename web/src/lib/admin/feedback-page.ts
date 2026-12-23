import { readFeedbackPage, toFeedbackHref, toFeedbackSearchQuery, type FeedbackPage } from '#lib/admin/filter.js';
import { Constants } from '#lib/constants.js';
import { queryClient } from '#lib/queries/client.js';
import { getConfigQuery, searchFeedbackQuery } from '#lib/queries/feedback.query.js';
import { FeedbackHttpError } from '@futo-org/feedback-sdk';
import { error, redirect } from '@sveltejs/kit';

type Load = { url: URL; parent: () => Promise<unknown> };

export const loadFeedbackPage = async (
  { url: { searchParams }, parent }: Load,
  projectId: string | null = null,
): Promise<{ page: FeedbackPage }> => {
  const projectIds = await loadProjectIds(parent);
  if (projectId !== null && !projectIds.includes(projectId)) {
    error(Constants.Http.NotFound, 'Not found');
  }

  const page = readFeedbackPage(searchParams, projectIds, projectId);
  try {
    await queryClient.query(searchFeedbackQuery(toFeedbackSearchQuery(page)));
  } catch (error_) {
    if (error_ instanceof FeedbackHttpError && error_.status === Constants.Http.BadRequest && page.cursors.length > 0) {
      redirect(Constants.Http.TemporaryRedirect, toFeedbackHref(page.filter, { projectId }));
    }

    throw error_;
  }

  return { page };
};

export const loadProjectIds = async (parent: Load['parent']) => {
  void queryClient.prefetchQuery(getConfigQuery());
  await parent();
  const { projects } = await queryClient.query(getConfigQuery());
  return projects.map(({ id }) => id);
};
