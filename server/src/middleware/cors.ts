import { Constants as Sdk } from '@futo-org/feedback-sdk';
import { cors } from 'itty-router';
import { Constants } from '../constants.js';
import type { AppRequest } from '../router.js';

const { preflight, corsify } = cors(Constants.Http.SubmitCors);

export const answerPreflight = preflight;

export const allowOtherOrigins = (response: Response, request: AppRequest) =>
  request.route === Sdk.Api.SubmitPath ? corsify(response) : response;
