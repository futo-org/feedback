import { Constants } from '#lib/constants.js';
import { FeedbackHttpError } from '@futo-org/feedback-sdk';
import { error } from '@sveltejs/kit';

export const findOrNotFound = async <T>(load: () => Promise<T>): Promise<T> => {
  try {
    return await load();
  } catch (error_) {
    if (error_ instanceof FeedbackHttpError && error_.status === Constants.Http.NotFound) {
      error(Constants.Http.NotFound, 'Not found');
    }

    throw error_;
  }
};
