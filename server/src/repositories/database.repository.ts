export class DatabaseRepository {
  constructor(private database: D1Database) {}

  async getSizeBytes() {
    const { meta } = await this.database.prepare('SELECT 1').all();
    return meta.size_after;
  }
}
