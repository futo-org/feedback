export const persistPath = '.wrangler/scale';

export const apiKeySecret = 'fbk_local-load-test';

export const raisedApiKeyLimit = {
  API_KEY_RATE_LIMITER: { type: 'ratelimit', namespace_id: '1003', simple: { limit: 1_000_000, period: 60 } },
} as const;

export const sessionToken = 'local-load-test';

export const rareWord = 'zeppelin';

export const rareWordReports = 20;

export const busyAddresses = [
  { ip: '198.51.100.7', share: 0.01 },
  { ip: '203.0.113.9', share: 0.001 },
  { ip: '2001:db8::bad', share: 0.001 },
];

export const commonWords =
  'the to and i a is it in of my on when not upload photo app after album for this that with but from photos server video videos mobile web update version library sync backup phone android ios timeline search shared date time wrong missing error crash fails slow button page screen login user admin thumbnail map face people person folder file files note notes device again every still only one two all no does can would could please thanks have has are was be been they them then than into over between while because before since until open close click tap scroll swipe delete restore trash archive favorite download export import scan camera lens memory storage disk database docker container restart log logs network wifi offline online proxy certificate password token link share public private partner email notification setting settings theme dark light font language translation keyboard shortcut desktop browser firefox chrome safari tablet widget background battery permission metadata exif sidecar timezone offset location gps duplicate stack burst live motion raw heic jpeg png transcode playback subtitle audio quality resolution rotate crop edit filter tag rating description title sort group order newest oldest first last year month week today yesterday morning night'.split(
    ' ',
  );
