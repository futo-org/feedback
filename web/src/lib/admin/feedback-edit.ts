import {
  CloseReason,
  FeedbackStatus,
  type FeedbackSummaryResponseDto,
  type FeedbackUpdateRequestDto,
} from '@futo-org/feedback-sdk';

type FeedbackEditForm = { status: FeedbackStatus; closeReason: CloseReason };

type SavedFeedback = Pick<FeedbackSummaryResponseDto, 'status' | 'closeReason'>;

export const toFeedbackEditForm = ({ status, closeReason }: SavedFeedback): FeedbackEditForm => ({
  status,
  closeReason: closeReason ?? CloseReason.Resolved,
});

export const toFeedbackUpdate = (
  saved: SavedFeedback,
  { status, closeReason }: FeedbackEditForm,
): FeedbackUpdateRequestDto | undefined => {
  const isClosed = status === FeedbackStatus.Closed;
  const update: FeedbackUpdateRequestDto = {
    ...(status !== saved.status && { status }),
    ...(isClosed && closeReason !== saved.closeReason && { closeReason }),
  };

  return Object.keys(update).length === 0 ? undefined : update;
};
