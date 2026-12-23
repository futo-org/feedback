import { Constants } from '#lib/constants.js';
import { Constants as Sdk, SignInFailure } from '@futo-org/feedback-sdk';
import type { PageLoad } from './$types.js';

export const load = (({ url }) => {
  const param = url.searchParams.get(Sdk.SignInFailure.ReasonParam);
  const reason = Object.values(SignInFailure).find((item) => item === param) ?? SignInFailure.Failed;

  return { failure: Constants.SignInFailures[reason] };
}) satisfies PageLoad;
