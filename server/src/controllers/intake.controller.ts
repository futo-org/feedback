import { getApp } from '../app.js';
import { Constants } from '../constants.js';
import { IntakeLane, IntakeOutcome } from '../enum.js';
import type { LoggingRepository } from '../repositories/logging.repository.js';
import { getTelemetry } from '../telemetry.js';
import { recordEvent } from '../utils/request-scope.js';
import { getRetryDelaySeconds } from '../utils/retry.js';

type Settlement = {
  logger: LoggingRepository;
  lane: IntakeLane;
  message: Message;
  result: PromiseSettledResult<IntakeOutcome>;
  retryOptions?: QueueRetryOptions;
};

export const consumeQueue = (batch: MessageBatch, env: Env, ctx: ExecutionContext) =>
  getTelemetry(env).handleTask({ ctx, run: () => consume(batch, env) });

const consume = async ({ queue, messages }: MessageBatch, env: Env) => {
  const { deadLetterQueue, intakeService, logger } = getApp(env);
  if (queue === deadLetterQueue) {
    const results = await Promise.allSettled(messages.map((message) => intakeService.recover(message)));
    for (const [index, message] of messages.entries()) {
      settle({ logger, lane: IntakeLane.DeadLetter, message, result: results[index] });
    }
    return;
  }

  const results = await intakeService.create(messages.map(({ body }) => body));
  for (const [index, message] of messages.entries()) {
    settle({
      logger,
      lane: IntakeLane.Intake,
      message,
      result: results[index],
      retryOptions: { delaySeconds: getRetryDelaySeconds(message.attempts) },
    });
  }
};

const settle = ({ logger, lane, message, result, retryOptions }: Settlement) => {
  if (result.status === 'fulfilled') {
    message.ack();
    countMessage(lane, result.value);
    return;
  }

  logger.error(result.reason);
  message.retry(retryOptions);
  countMessage(lane, IntakeOutcome.Retried);
};

const countMessage = (queue: IntakeLane, outcome: IntakeOutcome) =>
  recordEvent({ ...Constants.Telemetry.Metrics.IntakeMessage, tags: { queue, outcome }, value: 1 });
