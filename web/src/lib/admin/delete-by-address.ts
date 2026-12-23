import { toAddressFilter, toFeedbackHref, type FeedbackPage } from '#lib/admin/filter.js';
import type { FeedbackClient } from '@futo-org/feedback-sdk';

type DeletePage = FeedbackClient['deleteFeedbackByAddress'];

type ListedReports = { count: number; hasMore: boolean };

const toPrompt = (reports: string) =>
  `This deletes ${reports}. Several people can share one address. This cannot be undone.`;

export const toDeletePrompt = (
  clientIp: string,
  { filter, cursors }: FeedbackPage,
  { count, hasMore }: ListedReports,
) => {
  const isWholeAddress = cursors.length === 0 && toFeedbackHref(filter) === toFeedbackHref(toAddressFilter(clientIp));
  if (!isWholeAddress) {
    return toPrompt(`every report from ${clientIp}, including the ones not listed here`);
  }

  if (hasMore) {
    return toPrompt(`more than ${count} reports from ${clientIp}`);
  }

  if (count === 0) {
    return null;
  }

  return toPrompt(count === 1 ? `the only report from ${clientIp}` : `all ${count} reports from ${clientIp}`);
};

export const deleteAllFrom = async (clientIp: string, deletePage: DeletePage) => {
  let total = 0;
  let isDone = false;
  while (!isDone) {
    const { deleted, hasMore } = await deletePage({ clientIp });
    total += deleted;
    isDone = !hasMore;
  }

  return total;
};

export const toDeletedMessage = (count: number) =>
  count === 1 ? '1 report deleted' : `${count.toLocaleString('en')} reports deleted`;
