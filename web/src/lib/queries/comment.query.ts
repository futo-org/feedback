import { api } from '#lib/queries/api.js';
import { asMutation, queryClient } from '#lib/queries/client.js';
import { QueryKeys } from '#lib/queries/query-keys.js';

const invalidateFeedbackItem = (id: string) => queryClient.invalidateQueries({ queryKey: QueryKeys.feedbackItem(id) });

export const createCommentMutation = () =>
  asMutation(api.createComment, {
    onSuccess: (_data, [feedbackId]) => invalidateFeedbackItem(feedbackId),
    meta: { success: { toast: 'Comment added' }, error: { toast: 'Unable to add the comment' } },
  });

export const deleteCommentMutation = () =>
  asMutation(api.deleteComment, {
    onSuccess: (_data, [feedbackId]) => invalidateFeedbackItem(feedbackId),
    meta: { success: { toast: 'Comment deleted' }, error: { toast: 'Unable to delete the comment' } },
  });
