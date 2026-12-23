import { apiKeyCreateRequestSchema, apiKeySearchQuerySchema, apiKeyUpdateRequestSchema } from '@futo-org/feedback-sdk';
import { json, status } from 'itty-router';
import { Constants } from '../constants.js';
import { idParamSchema } from '../dtos/param.dto.js';
import type { AdminRequest } from '../middleware/auth.js';
import { parseBody } from '../utils/body.js';
import { validate } from '../utils/validation.js';

const { Status } = Constants.Http;

export const searchApiKeys = ({ app, query }: AdminRequest) =>
  app.apiKeyService.search(validate(apiKeySearchQuerySchema, query));

export const createApiKey = async (request: AdminRequest) => {
  const dto = await parseBody(apiKeyCreateRequestSchema, request);
  const response = await request.app.apiKeyService.create(request.auth, dto);
  return json(response, { status: Status.Created });
};

export const updateApiKey = async (request: AdminRequest) => {
  const { id } = validate(idParamSchema, request.params);
  const dto = await parseBody(apiKeyUpdateRequestSchema, request);
  return request.app.apiKeyService.update(id, dto);
};

export const deleteApiKey = async ({ app, params }: AdminRequest) => {
  await app.apiKeyService.delete(validate(idParamSchema, params).id);
  return status(Status.NoContent);
};
