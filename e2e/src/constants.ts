export const Constants = {
  Issuer: {
    Compose: 'docker compose -p feedback-browser -f ../compose.yaml',
    ConfigUrl: 'http://localhost:9180/staff/.well-known/openid-configuration',
  },
  Worker: {
    DefaultPort: 8790,
    PortVariable: 'FEEDBACK_BROWSER_PORT',
    RateLimit: 10_000,
  },
  Turnstile: {
    Token: 'XXXX.DUMMY.TOKEN.XXXX',
    ScriptUrl: '**/turnstile/v0/api.js*',
  },
  OtherSiteUrl: 'https://photos.example.com/',
  Admin: {
    Username: 'staff-admin',
    Claims: { email: 'admin@futo.org', name: 'Avery Admin', role: 'feedback-admin' },
  },
  Viewport: {
    Desktop: { width: 1280, height: 720 },
    Phone: { width: 390, height: 844 },
  },
  Axe: {
    BlockingImpacts: new Set(['serious', 'critical']),
    LibraryViolations: [
      { rule: 'svg-img-alt', html: 'viewBox="0 0 24 24"' },
      { rule: 'nested-interactive', html: '<button type="button" class="flex w-full items-center justify-between' },
    ],
  },
  Timeout: {
    Intake: 30_000,
    Attempt: 1000,
    Announcement: 1000,
    Turnstile: 30_000,
    TurnstileScript: 5000,
    TurnstileLoad: 15_000,
    Test: 60_000,
    Expect: 10_000,
    Start: 180_000,
    Stop: 15_000,
  },
};
