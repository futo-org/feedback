import { FeedbackStatus, type CloseReason, type FeedbackClient } from '@futo-org/feedback-sdk';

export type FeedbackResolveForm = { closeReason: CloseReason; comment: string };

type ResolveApi = Pick<FeedbackClient, 'updateFeedback' | 'createComment'>;

export const resolveFeedback = async (api: ResolveApi, id: string, { closeReason, comment }: FeedbackResolveForm) => {
  const feedback = await api.updateFeedback(id, { status: FeedbackStatus.Closed, closeReason });
  if (comment.trim() !== '') {
    await api.createComment(id, { body: comment });
  }

  return feedback;
};
