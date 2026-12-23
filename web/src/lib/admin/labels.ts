import { Constants } from '#lib/constants.js';
import type { FeedbackSummaryResponseDto, ProjectResponseDto, ProjectSummaryResponseDto } from '@futo-org/feedback-sdk';

export const getProjectName = (projects: ProjectResponseDto[], projectId: string) =>
  projects.find(({ id }) => id === projectId)?.name ?? projectId;

export const getKindName = (projects: ProjectResponseDto[], projectId: string, kindId: string) =>
  projects.find(({ id }) => id === projectId)?.kinds.find(({ id }) => id === kindId)?.name ?? kindId;

export const toOpenCountLabel = ({
  openCount,
  hasMoreOpen,
}: Pick<ProjectSummaryResponseDto, 'openCount' | 'hasMoreOpen'>) => {
  if (openCount === 0) {
    return 'No open reports';
  }

  return `${openCount}${hasMoreOpen ? '+' : ''} open`;
};

export const toShortList = (items: string[]) => {
  const [first = '', ...rest] = items;
  if (rest.length === 0) {
    return first;
  }

  return `${first} +${rest.length}`;
};

export type StatusFields = Pick<FeedbackSummaryResponseDto, 'status' | 'closeReason'>;

export const getStatusLabel = ({ status, closeReason }: StatusFields, { showStatus = true } = {}) => {
  const statusLabel = Constants.StatusLabels[status];
  if (closeReason === null) {
    return statusLabel;
  }

  const reasonLabel = Constants.CloseReasonLabels[closeReason];
  return showStatus ? `${statusLabel} · ${reasonLabel}` : reasonLabel;
};

export const getStatusVisual = ({ closeReason }: Pick<StatusFields, 'closeReason'>) =>
  closeReason === null ? Constants.OpenVisual : Constants.CloseReasonVisuals[closeReason];
