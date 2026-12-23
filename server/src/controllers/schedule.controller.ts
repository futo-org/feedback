import { getApp } from '../app.js';
import { getTelemetry } from '../telemetry.js';

export const runSchedule = async ({ scheduledTime }: ScheduledController, env: Env, ctx: ExecutionContext) => {
  const telemetry = getTelemetry(env);
  await telemetry.writeHeartbeat();

  const now = new Date(scheduledTime);
  const { healthService, retentionService } = getApp(env);
  await telemetry.writeGauges(await healthService.getGauges(now));
  await telemetry.handleTask({ ctx, run: () => retentionService.purge(now) });
};
