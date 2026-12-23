import { deleteAllFrom, toDeletedMessage } from '#lib/admin/delete-by-address.js';
import { resolveFeedback, type FeedbackResolveForm } from '#lib/admin/feedback-resolve.js';
import { Constants } from '#lib/constants.js';
import { api } from '#lib/queries/api.js';
import { asMutation, queryClient } from '#lib/queries/client.js';
import { QueryKeys } from '#lib/queries/query-keys.js';
import type { FeedbackResponseDto, FeedbackSearchQueryDto } from '@futo-org/feedback-sdk';
import { toastManager } from '@immich/ui';
import { queryOptions } from '@tanstack/svelte-query';

export const getConfigQuery = () =>
  queryOptions({
    queryKey: QueryKeys.config(),
    queryFn: ({ signal }) => api.getConfig({ signal }),
  });

export const submitFeedbackMutation = () => asMutation(api.submitFeedback);

const invalidateFeedbackLists = () =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: QueryKeys.projects() }),
    queryClient.invalidateQueries({ queryKey: QueryKeys.feedbackSearches() }),
  ]);

export const searchFeedbackQuery = (query: FeedbackSearchQueryDto) =>
  queryOptions({
    queryKey: QueryKeys.feedbackSearch(query),
    queryFn: ({ signal }) => api.searchFeedback(query, { signal }),
    staleTime: Constants.Admin.FreshMs,
  });

export const getFeedbackQuery = (id: string) =>
  queryOptions({
    queryKey: QueryKeys.feedbackItem(id),
    queryFn: ({ signal }) => api.getFeedback(id, { signal }),
    staleTime: Constants.Admin.FreshMs,
  });

const storeFeedback = async (feedback: FeedbackResponseDto) => {
  queryClient.setQueryData(QueryKeys.feedbackItem(feedback.id), feedback);
  await invalidateFeedbackLists();
};

export const updateFeedbackMutation = () =>
  asMutation(api.updateFeedback, {
    onSuccess: storeFeedback,
    meta: { success: { toast: 'Report updated' }, error: { toast: 'Unable to update the report' } },
  });

export const resolveFeedbackMutation = () =>
  asMutation((id: string, form: FeedbackResolveForm) => resolveFeedback(api, id, form), {
    onSettled: (_data, _error, [id]) =>
      Promise.all([queryClient.invalidateQueries({ queryKey: QueryKeys.feedbackItem(id) }), invalidateFeedbackLists()]),
    meta: { success: { toast: 'Report closed' }, error: { toast: 'Unable to close the report' } },
  });

export const setFeedbackReadMutation = () =>
  asMutation((id: string, isRead: boolean) => api.updateFeedback(id, { isRead }), {
    onSuccess: storeFeedback,
  });

export const deleteFeedbackMutation = () =>
  asMutation(api.deleteFeedback, {
    onSuccess: async (_data, [id]) => {
      queryClient.removeQueries({ queryKey: QueryKeys.feedbackItem(id) });
      await invalidateFeedbackLists();
    },
    meta: { success: { toast: 'Report deleted' }, error: { toast: 'Unable to delete the report' } },
  });

export const deleteFeedbackByAddressMutation = () =>
  asMutation((clientIp: string) => deleteAllFrom(clientIp, api.deleteFeedbackByAddress), {
    mutationKey: QueryKeys.feedbackDeleteByAddress(),
    onSuccess: (count) => toastManager.primary(toDeletedMessage(count)),
    onSettled: async () => {
      queryClient.removeQueries({ queryKey: QueryKeys.feedbackItems() });
      await invalidateFeedbackLists();
    },
    meta: { error: { toast: 'Unable to delete every report' } },
  });
