import { json } from 'itty-router';
import { Constants } from '../constants.js';
import type { AppRequest } from '../router.js';

export const getConfig = ({ app }: AppRequest) =>
  json(app.configService.get(), { headers: { [Constants.Http.CacheControlHeader]: Constants.Config.CacheControl } });
