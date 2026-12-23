export type StoredObject = { key: string; body: Uint8Array | string; contentType: string };

export class StorageRepository {
  constructor(private bucket: R2Bucket) {}

  async put({ key, body, contentType }: StoredObject) {
    await this.bucket.put(key, body, { httpMetadata: { contentType } });
  }

  async get(key: string) {
    const object = await this.bucket.get(key);
    return object ? { body: object.body, size: object.size } : undefined;
  }

  async getJson(key: string): Promise<unknown> {
    const object = await this.bucket.get(key);
    return object?.json();
  }

  async count({ prefix, limit }: { prefix: string; limit: number }) {
    const { objects, truncated } = await this.bucket.list({ prefix, limit });
    return { count: objects.length, isCapped: truncated };
  }

  async delete(keys: string[]) {
    await this.bucket.delete(keys);
  }
}
