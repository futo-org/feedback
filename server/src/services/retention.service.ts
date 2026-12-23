import { DateTime } from 'luxon';
import { Constants } from '../constants.js';
import { PurgedResource } from '../enum.js';
import type { FeedbackRepository } from '../repositories/feedback.repository.js';
import type { SessionRepository } from '../repositories/session.repository.js';
import type { StorageRepository } from '../repositories/storage.repository.js';
import { toAttachmentKey, toDataKey } from '../utils/object-key.js';
import { recordEvent } from '../utils/request-scope.js';

type Repositories = {
  feedbackRepository: FeedbackRepository;
  sessionRepository: SessionRepository;
  storageRepository: StorageRepository;
};

const { GraceDays, ReportsPerRun } = Constants.Retention;

export class RetentionService {
  constructor(private repositories: Repositories) {}

  async purge(now: Date) {
    await this.repositories.sessionRepository.deleteExpired(now.toISOString());
    await this.purgeReports(now);
  }

  private async purgeReports(now: Date) {
    const { feedbackRepository, storageRepository } = this.repositories;
    const before = DateTime.fromJSDate(now, { zone: 'utc' }).minus({ days: GraceDays }).toJSDate().toISOString();
    const reports = await feedbackRepository.getDeleted({ before, limit: ReportsPerRun });
    const ids = reports.map(({ id }) => id);
    const keys: string[] = [];
    if (ids.length > 0) {
      const attachments = await feedbackRepository.getAttachmentIds(ids);
      keys.push(
        ...attachments.map(({ feedbackId, id }) => toAttachmentKey(feedbackId, id)),
        ...reports.filter(({ kind }) => kind !== null).map(({ id }) => toDataKey(id)),
      );
      await storageRepository.delete(keys);
      await feedbackRepository.purge(ids);
    }

    countPurged(PurgedResource.Report, ids.length);
    countPurged(PurgedResource.Object, keys.length);
  }
}

const countPurged = (resource: PurgedResource, value: number) =>
  recordEvent({ ...Constants.Telemetry.Metrics.Purged, tags: { resource }, value });
