import { type O11yConfig, parseO11yEnv } from './env.js';
import { LoggingRepository } from './repositories/logging.repository.js';
import { O11yRepository } from './repositories/o11y.repository.js';
import { TelemetryService } from './services/telemetry.service.js';

const services = new WeakMap<Env, TelemetryService>();

export const getTelemetry = (env: Env): TelemetryService => {
  const cached = services.get(env);
  if (cached) {
    return cached;
  }

  const logger = new LoggingRepository();
  const config = getConfig(env, logger);
  const service = new TelemetryService(
    { isStrict: config?.isLocal ?? false, traceSampleRate: config?.traceSampleRate ?? 0 },
    { logger, o11yRepository: config && new O11yRepository(config, logger) },
  );
  services.set(env, service);
  return service;
};

const getConfig = (env: Env, logger: LoggingRepository): O11yConfig | null => {
  try {
    return parseO11yEnv(env);
  } catch (error) {
    logger.error(error);
    return null;
  }
};
