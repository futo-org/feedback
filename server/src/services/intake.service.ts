import { FeedbackStatus } from '@futo-org/feedback-sdk';
import { DateTime } from 'luxon';
import { Constants } from '../constants.js';
import { type IntakeMessage, intakeMessageSchema } from '../dtos/intake.dto.js';
import { IntakeLane, IntakeOutcome } from '../enum.js';
import type { FeedbackRepository } from '../repositories/feedback.repository.js';
import type { LoggingRepository } from '../repositories/logging.repository.js';
import type { StorageRepository } from '../repositories/storage.repository.js';
import { toBucket } from '../utils/histogram.js';
import { toDeadLetterKey, toInvalidDeadLetterKey } from '../utils/object-key.js';
import { recordEvent } from '../utils/request-scope.js';

type Repositories = {
  feedbackRepository: FeedbackRepository;
  logger: LoggingRepository;
  storageRepository: StorageRepository;
};

type DeadLetter = { id: string; body: unknown };

export class IntakeService {
  constructor(private repositories: Repositories) {}

  async create(bodies: unknown[]): Promise<PromiseSettledResult<IntakeOutcome>[]> {
    const results = bodies.map((body) => intakeMessageSchema.safeParse(body));
    const isStored = await this.insertAll(results.flatMap(({ data }) => data ?? []));
    return Promise.allSettled(
      results.map(async ({ data, error }) => {
        if (error) {
          throw error;
        }

        if (!isStored) {
          await this.insert(IntakeLane.Intake, [data]);
        }
        return IntakeOutcome.Stored;
      }),
    );
  }

  async recover({ id, body }: DeadLetter) {
    const { success, data: message, error } = intakeMessageSchema.safeParse(body);
    if (!success) {
      await this.save(toInvalidDeadLetterKey(id), body);
      this.repositories.logger.error(error);
      return IntakeOutcome.Unreadable;
    }

    const key = toDeadLetterKey(message.id);
    await this.save(key, body);
    await this.insert(IntakeLane.DeadLetter, [message]);
    await this.repositories.storageRepository.delete([key]);
    return IntakeOutcome.Stored;
  }

  private async save(key: string, body: unknown) {
    await this.repositories.storageRepository.put({
      key,
      body: JSON.stringify(body),
      contentType: Constants.Storage.JsonType,
    });
  }

  private async insertAll(messages: IntakeMessage[]) {
    if (messages.length === 0) {
      return true;
    }

    try {
      await this.insert(
        IntakeLane.Intake,
        messages.toSorted((a, b) => a.id.localeCompare(b.id)),
      );
      return true;
    } catch (error) {
      this.repositories.logger.warn(`Storing ${messages.length} reports one at a time`, error);
      return false;
    }
  }

  private async insert(lane: IntakeLane, messages: IntakeMessage[]) {
    await this.repositories.feedbackRepository.create(messages.map((message) => toReport(message)));
    for (const { createdAt } of messages) {
      recordDelay(lane, createdAt);
    }
  }
}

const recordDelay = (queue: IntakeLane, createdAt: string) => {
  const delayMs = DateTime.now().diff(DateTime.fromISO(createdAt)).toMillis();
  recordEvent(toBucket(Constants.Telemetry.Metrics.IntakeDelay, { queue }, Math.max(0, delayMs)));
};

const toReport = ({ version: _, attachments, ...report }: IntakeMessage) => {
  const { id: feedbackId, createdAt } = report;
  return {
    ...report,
    status: FeedbackStatus.Open,
    updatedAt: createdAt,
    attachments: attachments.map((attachment) => ({ ...attachment, feedbackId, createdAt })),
  };
};
