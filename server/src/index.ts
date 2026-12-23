import type { IRequest } from 'itty-router';
import { consumeQueue } from './controllers/intake.controller.js';
import { runSchedule } from './controllers/schedule.controller.js';
import { router } from './router.js';
import { getTelemetry } from './telemetry.js';

export default {
  fetch: (request: Request, env, ctx) =>
    getTelemetry(env).handleRequest({
      request,
      ctx,
      respond: () => router.fetch(request, env, ctx),
      getRoute: () => (request as Partial<IRequest>).route,
    }),
  queue: consumeQueue,
  scheduled: runSchedule,
} satisfies ExportedHandler<Env>;
