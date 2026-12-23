import { Constants } from '#lib/constants.js';
import { queryClient } from '#lib/queries/client.js';
import { getConfigQuery } from '#lib/queries/feedback.query.js';
import { FeedbackHttpError } from '@futo-org/feedback-sdk';
import { error } from '@sveltejs/kit';
import type { PageLoad } from './$types.js';

export const load = (async () => {
  try {
    await queryClient.query(getConfigQuery());
  } catch (error_) {
    error(
      error_ instanceof FeedbackHttpError ? error_.status : Constants.Http.InternalServerError,
      'Unable to load the feedback form',
    );
  }
}) satisfies PageLoad;
