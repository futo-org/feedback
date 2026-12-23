export class RateLimitRepository {
  constructor(private limiter: RateLimit) {}

  limit(key: string) {
    return this.limiter.limit({ key });
  }
}
