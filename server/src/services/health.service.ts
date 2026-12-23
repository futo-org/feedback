import { DateTime } from 'luxon';
import { Constants } from '../constants.js';
import { Dependency, IntakeLane } from '../enum.js';
import type { DatabaseRepository } from '../repositories/database.repository.js';
import type { LoggingRepository } from '../repositories/logging.repository.js';
import type { OAuthRepository } from '../repositories/oauth.repository.js';
import type { QueueRepository } from '../repositories/queue.repository.js';
import type { StorageRepository } from '../repositories/storage.repository.js';
import type { Sample } from '../utils/line-protocol.js';
import { withTimeout } from '../utils/with-timeout.js';

type Repositories = {
  databaseRepository: DatabaseRepository;
  logger: LoggingRepository;
  oauthRepository: OAuthRepository;
  queueRepository: QueueRepository;
  storageRepository: StorageRepository;
};

const { MaxDeadLetters, ProbeTimeoutMs } = Constants.Health;
const { DatabaseSize, DeadLetterObjects, DependencyUp, QueueBacklogMessages, QueueOldestMessageAge } =
  Constants.Telemetry.Metrics;

export class HealthService {
  constructor(private repositories: Repositories) {}

  async getGauges(now: Date): Promise<Sample[]> {
    const gauges = await Promise.all([
      this.probe(Dependency.D1, () => this.getDatabaseSize()),
      this.probe(Dependency.R2, () => this.getDeadLetterObjects()),
      this.probe(Dependency.Queue, () => this.getIntakeBacklog(now)),
      this.probe(Dependency.Issuer, () => this.repositories.oauthRepository.requireReachable()),
    ]);
    return gauges.flat();
  }

  private async probe(dependency: Dependency, check: () => Promise<Sample[] | void>): Promise<Sample[]> {
    try {
      const gauges = await withTimeout(check(), ProbeTimeoutMs);
      return [toUp(dependency, 1), ...(gauges ?? [])];
    } catch (error) {
      this.repositories.logger.error(`${dependency} did not answer its check`, error);
      return [toUp(dependency, 0)];
    }
  }

  private async getDatabaseSize(): Promise<Sample[]> {
    return [{ ...DatabaseSize, tags: {}, value: await this.repositories.databaseRepository.getSizeBytes() }];
  }

  private async getDeadLetterObjects(): Promise<Sample[]> {
    const prefix = `${Constants.Storage.DeadLetterPrefix}/`;
    const { count, isCapped } = await this.repositories.storageRepository.count({ prefix, limit: MaxDeadLetters });
    if (isCapped) {
      this.repositories.logger.warn(`More than ${MaxDeadLetters} objects under ${prefix}, stopped counting`);
    }

    return [{ ...DeadLetterObjects, tags: {}, value: count }];
  }

  private async getIntakeBacklog(now: Date): Promise<Sample[]> {
    const { messageCount, oldestMessageAt } = await this.repositories.queueRepository.getBacklog();
    const oldest = DateTime.fromJSDate(oldestMessageAt ?? now);
    const ageSeconds = Math.max(0, DateTime.fromJSDate(now).diff(oldest).as('seconds'));
    const tags = { queue: IntakeLane.Intake };
    return [
      { ...QueueBacklogMessages, tags, value: messageCount },
      { ...QueueOldestMessageAge, tags, value: ageSeconds },
    ];
  }
}

const toUp = (dependency: Dependency, value: number): Sample => ({ ...DependencyUp, tags: { dependency }, value });
