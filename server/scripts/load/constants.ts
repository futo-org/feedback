const StubPort = 8793;

export const Constants = {
  Local: {
    WorkerPort: 8792,
    StubPort,
    PersistPath: '.wrangler/load',
    SubmitsPerMinute: 1_000_000,
  },
  Stub: {
    Origin: `http://localhost:${StubPort}`,
    SiteverifyHost: 'challenges.cloudflare.com',
    SiteverifyPath: '/turnstile/v0/siteverify',
    GatewayToken: 'load-test-token',
    SettleMs: 10_000,
  },
  Stage: {
    HostLabel: /^local-[a-z0-9-]+$/,
    DatabasePrefix: 'feedback-dev-',
    ApiUrl: 'https://api.cloudflare.com/client/v4',
  },
  Drain: {
    BudgetMs: 25_000,
    PollMs: 250,
  },
};
