import { Constants } from '../constants.js';

const { FeedbackPrefix, DataName, DeadLetterPrefix, InvalidDeadLetterPrefix } = Constants.Storage;

export const toAttachmentKey = (feedbackId: string, attachmentId: string) =>
  `${FeedbackPrefix}/${feedbackId}/${attachmentId}`;

export const toDataKey = (feedbackId: string) => `${FeedbackPrefix}/${feedbackId}/${DataName}`;

export const toDeadLetterKey = (feedbackId: string) => `${DeadLetterPrefix}/${feedbackId}.json`;

export const toInvalidDeadLetterKey = (messageId: string) => `${InvalidDeadLetterPrefix}/${messageId}.json`;
