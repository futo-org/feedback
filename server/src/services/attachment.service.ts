import type { AttachmentDownload } from '../dtos/attachment.dto.js';
import { HttpError } from '../errors.js';
import type { FeedbackRepository } from '../repositories/feedback.repository.js';
import type { StorageRepository } from '../repositories/storage.repository.js';
import { toAttachmentKey } from '../utils/object-key.js';

type Repositories = { feedbackRepository: FeedbackRepository; storageRepository: StorageRepository };

export class AttachmentService {
  constructor(private repositories: Repositories) {}

  async download(feedbackId: string, attachmentId: string): Promise<AttachmentDownload> {
    const attachment = await this.repositories.feedbackRepository.getAttachment(feedbackId, attachmentId);
    if (!attachment) {
      throw HttpError.attachmentNotFound();
    }

    const object = await this.repositories.storageRepository.get(toAttachmentKey(feedbackId, attachmentId));
    if (!object) {
      throw HttpError.attachmentNotFound();
    }

    return { ...attachment, ...object };
  }
}
