import type { IntakeMessage } from '../dtos/intake.dto.js';

export class QueueRepository {
  constructor(private queue: Queue) {}

  async send(message: IntakeMessage) {
    await this.queue.send(message);
  }

  async getBacklog() {
    const { backlogCount, oldestMessageTimestamp } = await this.queue.metrics();
    return { messageCount: backlogCount, oldestMessageAt: oldestMessageTimestamp ?? null };
  }
}
