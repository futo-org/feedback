import type { FeedbackSearchQueryDto } from '@futo-org/feedback-sdk';

export const QueryKeys = {
  authStatus: () => ['auth', 'status'] as const,
  config: () => ['config'] as const,
  projects: () => ['projects'] as const,
  feedbackSearches: () => ['feedback', 'search'] as const,
  feedbackSearch: (query: FeedbackSearchQueryDto) => ['feedback', 'search', query] as const,
  feedbackItems: () => ['feedback', 'item'] as const,
  feedbackItem: (id: string) => ['feedback', 'item', id] as const,
  feedbackDeleteByAddress: () => ['feedback', 'delete-by-address'] as const,
  apiKeys: () => ['api-keys'] as const,
};
