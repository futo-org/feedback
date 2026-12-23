import { v7 } from 'uuid';
import type { StoredObject } from '../src/repositories/storage.repository.ts';
import { searchIndexSql } from '../src/schema/search-index.ts';

type SampleFile = { fileName: string; body: string };

type SampleComment = { author: keyof typeof commentAuthors; hoursLater: number; body: string };

type Report = {
  project: 'immich' | 'futo-notes';
  category: 'bug' | 'feature' | 'improvement' | 'question' | 'correction' | 'thank-you' | 'other';
  title: string;
  description: string;
  kind?: 'datetime' | 'geocoding';
  data?: object;
  files?: SampleFile[];
  comments?: SampleComment[];
};

const sampleKeyId = '01940000-0000-7000-8000-000000000001';
const sampleKeyName = 'Triage agent';

const commentAuthors = {
  avery: { type: 'admin', id: 'staff-admin', name: 'Avery Admin' },
  riley: { type: 'admin', id: 'staff-riley', name: 'Riley Chen' },
  agent: { type: 'api-key', id: sampleKeyId, name: sampleKeyName },
};

const serverLog: SampleFile = {
  fileName: 'immich-server.log',
  body: [
    '[Nest] 7  - 12/08/2026, 2:14:07 AM     LOG [Microservices:JobService] Generating thumbnails for 1,204 assets',
    '[Nest] 7  - 12/08/2026, 2:14:31 AM    WARN [Microservices:MediaService] Slow decode of DSC_4410.NEF: 18.2 s',
    '[Nest] 7  - 12/08/2026, 2:14:52 AM   ERROR [Microservices:MediaService] Unable to allocate 412 MiB for DSC_4411.NEF',
    '<--- Last few GCs --->',
    'FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory',
    '',
  ].join('\n'),
};

const kernelLog: SampleFile = {
  fileName: 'dmesg.txt',
  body: [
    '[81234.118402] node invoked oom-killer: gfp_mask=0x140cca(GFP_HIGHUSER_MOVABLE|__GFP_COMP), order=0',
    '[81234.118951] Out of memory: Killed process 2217 (node) total-vm:5318204kB, anon-rss:3301880kB',
    '',
  ].join('\n'),
};

const newDateTime = ({
  fileName,
  tags,
  createdAt,
  result,
  expected,
}: {
  fileName: string;
  tags: Record<string, string>;
  createdAt: string;
  result: { dateTimeOriginal: string; localDateTime: string; timeZone: string | null; dateSource: string } | null;
  expected: { localDateTime: string; timeZone: string | null };
}) => ({
  version: 1,
  fileName,
  fileType: 'image/jpeg',
  evidence: { tags, sidecarTags: null, file: { createdAt, modifiedAt: createdAt, birthtime: null } },
  result: result && {
    engine: 'exif 1.0.0',
    ...result,
    timeZoneSource: null,
    dateConfidence: 'high',
    timeZoneConfidence: 'low',
  },
  previous: null,
  verdict: 'both-wrong',
  expected,
});

type Place = [city: string | null, state: string | null, country: string | null];

const newGeocoding = (
  [latitude, longitude]: [number, number],
  actual: Place,
  expected: Place,
  tool: object | null,
) => ({
  version: 1,
  tool,
  input: { latitude, longitude },
  actual: newPlace(actual),
  expected: newPlace(expected),
});

const newPlace = ([city, state, country]: Place) => ({ country, state, city });

const immichTool = { name: 'immich', version: '2.4.0', build: 'cities500-2026-11' };
const olderImmichTool = { name: 'immich', version: '2.3.1', build: 'cities500-2026-08' };

const reports: Report[] = [
  {
    project: 'immich',
    category: 'bug',
    title: 'Upload stalls at 99%',
    description: 'Uploading a 2 GB video from the web app stops at 99% and never finishes.\n\nSmaller files work fine.',
    comments: [
      {
        author: 'agent',
        hoursLater: 1,
        body: 'Looks like the proxy timeout reports from last month.\n\nSimilar titles:\n- Upload stuck at 99%\n- Large video never finishes',
      },
      { author: 'avery', hoursLater: 20, body: 'Not the proxy. It also happens on a direct connection.' },
      {
        author: 'riley',
        hoursLater: 52,
        body: 'Reproduced with a 2.1 GB file:\n1. Upload from the web app\n2. Wait for 99%\n3. The last chunk is sent twice',
      },
      { author: 'avery', hoursLater: 170, body: 'Fix is in review.' },
    ],
  },
  {
    project: 'immich',
    category: 'correction',
    title: 'Wrong date for photos taken abroad',
    description: 'Photos from my trip to Japan show the time in my home time zone instead of the local time.',
    kind: 'datetime',
    data: newDateTime({
      fileName: 'DSC_0218.jpg',
      tags: { DateTimeOriginal: '2026:10:03 09:12:44', OffsetTimeOriginal: '+09:00', Make: 'Nikon' },
      createdAt: '2026-10-03T00:12:44Z',
      result: {
        dateTimeOriginal: '2026-10-03T00:12:44Z',
        localDateTime: '2026-10-02T20:12:44Z',
        timeZone: 'America/New_York',
        dateSource: 'DateTimeOriginal',
      },
      expected: { localDateTime: '2026-10-03T09:12:44', timeZone: 'Asia/Tokyo' },
    }),
    comments: [
      { author: 'agent', hoursLater: 2, body: 'The file has OffsetTimeOriginal +09:00, and the new result uses it.' },
      { author: 'riley', hoursLater: 30, body: 'Good sample. Added to the date tests.' },
    ],
  },
  {
    project: 'immich',
    category: 'feature',
    title: 'Dark mode for the map view',
    description: 'The map is very bright at night. A dark map style would match the rest of the app.',
  },
  {
    project: 'immich',
    category: 'correction',
    title: 'Lower Manhattan shows up as Hoboken',
    description: 'Everything I take near the Battery ends up on the wrong side of the river.',
    kind: 'geocoding',
    data: newGeocoding(
      [40.7033, -74.017],
      ['Hoboken', 'New Jersey', 'United States'],
      ['New York', 'New York', 'United States'],
      immichTool,
    ),
  },
  {
    project: 'futo-notes',
    category: 'bug',
    title: 'Sync conflict after editing offline on two devices',
    description:
      'I edited the same note on my phone and laptop while offline.\n\nWhen both came back online one edit disappeared without a conflict copy.\n\nSteps:\n1. Turn off wifi on both\n2. Edit the same line\n3. Reconnect',
  },
  {
    project: 'futo-notes',
    category: 'question',
    title: 'Export?',
    description: 'How do I export all notes as markdown?',
  },
  {
    project: 'immich',
    category: 'bug',
    title:
      'Face recognition merges two different people into one person after the nightly job runs, even after I separate them manually several times',
    description:
      'Every morning my two kids are merged into one person again.\n\nI split them in the people view, assign the right faces, and the next day they are merged back.\n\nThis started after updating to 2.4.0. Before that the people were stable for months.',
    comments: [
      {
        author: 'riley',
        hoursLater: 5,
        body: 'Asked for the server log by email.\n\nWaiting for an answer before we look further.',
      },
    ],
  },
  {
    project: 'immich',
    category: 'thank-you',
    title: 'Thank you from immich-web',
    description: 'Just wanted to say the app is great.',
  },
  {
    project: 'immich',
    category: 'bug',
    title: 'HEIC thumbnails are black',
    description: 'Thumbnails for HEIC photos from my iPhone 16 are completely black. The full image opens fine.',
    comments: [
      { author: 'agent', hoursLater: 1, body: 'Three reports this week mention black HEIC thumbnails.' },
      { author: 'avery', hoursLater: 26, body: 'Only with HDR photos. The 10-bit decode is missing in this build.' },
      { author: 'riley', hoursLater: 98, body: 'Confirmed on an iPhone 15 as well.' },
    ],
  },
  {
    project: 'futo-notes',
    category: 'feature',
    title: 'Pin notes to the top',
    description: 'I would like to pin a few notes so they stay above everything else.',
  },
  {
    project: 'immich',
    category: 'correction',
    title: 'Correction from immich-desktop',
    description:
      'Expected: Strasbourg, Grand Est, France. Actual: Kehl, Baden-Württemberg, Germany. Location: 48.5734, 7.7987.',
    kind: 'geocoding',
    data: newGeocoding(
      [48.5734, 7.7987],
      ['Kehl', 'Baden-Württemberg', 'Germany'],
      ['Strasbourg', 'Grand Est', 'France'],
      immichTool,
    ),
  },
  {
    project: 'immich',
    category: 'correction',
    title: 'Date shows 1970 for scanned photos',
    description: 'Old scanned photos without EXIF show January 1 1970.',
    kind: 'datetime',
    data: newDateTime({
      fileName: 'scan-1984-07-15.jpg',
      tags: { Make: 'Epson', Model: 'Perfection V600' },
      createdAt: '1970-01-01T00:00:00Z',
      result: {
        dateTimeOriginal: '1970-01-01T00:00:00Z',
        localDateTime: '1970-01-01T00:00:00Z',
        timeZone: 'UTC',
        dateSource: 'file.createdAt',
      },
      expected: { localDateTime: '1984-07-15T00:00:00', timeZone: null },
    }),
  },
  {
    project: 'immich',
    category: 'question',
    title: 'Can I move the library to another disk?',
    description: 'My disk is almost full. What is the safest way to move the upload folder?',
  },
  {
    project: 'futo-notes',
    category: 'bug',
    title: 'Checklist items reorder themselves',
    description: 'After checking an item the list jumps and items change order.',
  },
  {
    project: 'immich',
    category: 'correction',
    title: 'Photos from the ferry have no place',
    description: 'Expected: Mariehamn, Åland, Finland. Actual: nothing. Location: 60.0215, 19.8874.',
    kind: 'geocoding',
    data: newGeocoding([60.0215, 19.8874], [null, null, null], ['Mariehamn', 'Åland', 'Finland'], olderImmichTool),
  },
  {
    project: 'immich',
    category: 'feature',
    title: 'Share albums with a link that expires',
    description: 'Shared links should be able to expire after a set number of days.',
  },
  {
    project: 'immich',
    category: 'bug',
    title: 'Video playback stutters on Android',
    description: 'Videos recorded in 4K stutter on my Pixel 8. The same video plays fine on the web.',
    comments: [{ author: 'avery', hoursLater: 9, body: 'Could not reproduce on a Pixel 9. Need a Pixel 8 to check.' }],
  },
  {
    project: 'futo-notes',
    category: 'improvement',
    title: 'Font is hard to read',
    description: 'The default font is too thin on my e-ink tablet.',
  },
  {
    project: 'immich',
    category: 'bug',
    title: 'Timeline jumps when scrolling fast',
    description: 'Scrolling quickly through 2019 makes the timeline jump back to 2023.',
  },
  {
    project: 'immich',
    category: 'correction',
    title: 'Vatican Museums listed under Rome',
    description: 'The city and country are both wrong for the whole visit.',
    kind: 'geocoding',
    data: newGeocoding([41.9065, 12.4536], ['Rome', 'Lazio', 'Italy'], ['Vatican City', null, 'Vatican City'], null),
  },
  {
    project: 'immich',
    category: 'correction',
    title: 'Time off by one hour after daylight saving change',
    description: 'Photos taken the morning after the DST change are one hour late.',
    kind: 'datetime',
    data: newDateTime({
      fileName: 'PXL_20261025_071500.jpg',
      tags: { DateTimeOriginal: '2026:10:25 08:15:00', OffsetTimeOriginal: '+01:00', Make: 'Google' },
      createdAt: '2026-10-25T07:15:00Z',
      result: {
        dateTimeOriginal: '2026-10-25T07:15:00Z',
        localDateTime: '2026-10-25T09:15:00Z',
        timeZone: 'UTC+2',
        dateSource: 'DateTimeOriginal',
      },
      expected: { localDateTime: '2026-10-25T08:15:00', timeZone: 'Europe/Berlin' },
    }),
  },
  {
    project: 'futo-notes',
    category: 'feature',
    title: 'Tags',
    description: 'Folders are not enough. Tags would let a note live in two places.',
  },
  {
    project: 'immich',
    category: 'question',
    title: 'Does the mobile app back up in the background on iOS?',
    description: 'It seems to only upload when the app is open.',
  },
  {
    project: 'immich',
    category: 'bug',
    title: 'Search returns nothing for "beach"',
    description: 'Smart search returns no results for beach even though I have hundreds of beach photos.',
  },
  {
    project: 'futo-notes',
    category: 'bug',
    title: 'Crash when pasting a large table',
    description: 'Pasting a table copied from a spreadsheet crashes the app.\n\nIt happens with about 200 rows.',
  },
  {
    project: 'immich',
    category: 'feature',
    title: 'Hide screenshots from the timeline',
    description: 'Screenshots clutter my timeline. An option to keep them only in an album would help.',
  },
  {
    project: 'immich',
    category: 'other',
    title: 'Translation mistake in German',
    description: 'The button says "Hochladen abbrechen" where it should say "Hochladen".',
  },
  {
    project: 'immich',
    category: 'correction',
    title: 'Shibuya instead of Shinjuku',
    description: 'I took these in front of Shinjuku station.',
    kind: 'geocoding',
    data: newGeocoding([35.6896, 139.7006], ['Shibuya', 'Tokyo', 'Japan'], ['Shinjuku', 'Tokyo', 'Japan'], null),
  },
  {
    project: 'futo-notes',
    category: 'question',
    title: 'Where are notes stored on Android?',
    description: 'I want to include them in my own backup.',
  },
  {
    project: 'immich',
    category: 'bug',
    title: 'Live photos lose their video after editing',
    description: 'After rotating a live photo the motion part no longer plays.',
  },
  {
    project: 'immich',
    category: 'correction',
    title: 'Burst photos all get the same time',
    description: 'A burst of 20 photos all show the same second, so the order is random.',
    kind: 'datetime',
    data: newDateTime({
      fileName: 'IMG_4471.jpg',
      tags: { DateTimeOriginal: '2026:07:04 16:20:31', SubSecTimeOriginal: '45', Make: 'Canon' },
      createdAt: '2026-07-04T14:20:31Z',
      result: {
        dateTimeOriginal: '2026-07-04T14:20:31Z',
        localDateTime: '2026-07-04T16:20:31Z',
        timeZone: 'Europe/Paris',
        dateSource: 'DateTimeOriginal',
      },
      expected: { localDateTime: '2026-07-04T16:20:31.450', timeZone: 'Europe/Paris' },
    }),
  },
  {
    project: 'futo-notes',
    category: 'feature',
    title: 'Keyboard shortcut for a new note',
    description: 'Ctrl+N on desktop would be faster than clicking the plus button.',
  },
  {
    project: 'immich',
    category: 'bug',
    title: 'Map pins missing for some photos',
    description: 'Photos with GPS data from my DJI drone do not show up on the map.',
  },
  {
    project: 'immich',
    category: 'question',
    title: 'Hardware transcoding on Intel Arc?',
    description: 'Is QSV supported on Arc A380 cards?',
  },
  {
    project: 'futo-notes',
    category: 'bug',
    title: 'Search ignores accents',
    description: 'Searching for "cafe" does not find notes containing "café".',
  },
  {
    project: 'immich',
    category: 'correction',
    title: 'Correction from immich-web',
    description:
      'Expected: Niagara Falls, Ontario, Canada. Actual: Niagara Falls, New York, United States. Location: 43.0896, -79.0849.',
    kind: 'geocoding',
    data: newGeocoding(
      [43.0896, -79.0849],
      ['Niagara Falls', 'New York', 'United States'],
      ['Niagara Falls', 'Ontario', 'Canada'],
      immichTool,
    ),
  },
  {
    project: 'immich',
    category: 'bug',
    title: 'Bug from immich-android',
    description: 'I set a custom cover for my album and it goes back to the first photo after a day.',
  },
  {
    project: 'immich',
    category: 'feature',
    title: 'Bulk edit dates',
    description: 'When importing old scans I want to set the date of 50 photos at once.',
  },
  {
    project: 'futo-notes',
    category: 'bug',
    title: 'Images in notes are blurry',
    description: 'Pasted screenshots look blurry until I tap them.',
  },
  {
    project: 'immich',
    category: 'question',
    title: 'Is there a limit on library size?',
    description: 'I have about 400k photos. Will the server cope?',
  },
  {
    project: 'immich',
    category: 'bug',
    title: 'Duplicate detection flags edited copies',
    description: 'The duplicate view shows my cropped edits as duplicates of the originals.',
  },
  {
    project: 'futo-notes',
    category: 'feature',
    title: 'Word count',
    description: 'Show the number of words in the current note somewhere at the bottom.',
  },
  {
    project: 'immich',
    category: 'correction',
    title: 'Memories show the wrong year',
    description:
      '"On this day" says 3 years ago for photos from last year.\n\nThe camera clock was wrong. The file names have the right date.',
    kind: 'datetime',
    data: newDateTime({
      fileName: 'IMG_20250812_101500.jpg',
      tags: { DateTimeOriginal: '2023:08:12 10:15:00', Make: 'Fujifilm' },
      createdAt: '2025-08-12T09:15:00Z',
      result: {
        dateTimeOriginal: '2023-08-12T09:15:00Z',
        localDateTime: '2023-08-12T10:15:00Z',
        timeZone: 'Europe/London',
        dateSource: 'DateTimeOriginal',
      },
      expected: { localDateTime: '2025-08-12T10:15:00', timeZone: 'Europe/London' },
    }),
  },
  {
    project: 'immich',
    category: 'thank-you',
    title: 'Love the new search',
    description: 'The new search is so much faster. Great work to the team.',
  },
  {
    project: 'futo-notes',
    category: 'bug',
    title: 'App forgets the dark theme',
    description: 'Every restart the app switches back to the light theme.',
  },
  {
    project: 'immich',
    category: 'correction',
    title: 'Wrong country next to the border in Basel',
    description: 'Our street is in Basel, but the photos say France.',
    kind: 'geocoding',
    data: newGeocoding(
      [47.5676, 7.5714],
      ['Saint-Louis', 'Grand Est', 'France'],
      ['Basel', 'Basel-City', 'Switzerland'],
      olderImmichTool,
    ),
  },
  {
    project: 'immich',
    category: 'bug',
    title: 'Partner sharing hides archived photos forever',
    description: 'Photos my partner archived never show up for me, even after they unarchive them.',
  },
  {
    project: 'immich',
    category: 'feature',
    title: 'Sort albums by most recent photo',
    description: 'Albums sorted by creation date are not useful for shared albums that keep growing.',
  },
  {
    project: 'futo-notes',
    category: 'question',
    title: 'Can I share a note with someone?',
    description: 'Is there a way to send a read-only link to a note?',
  },
  {
    project: 'immich',
    category: 'bug',
    title: 'Bug from immich-web',
    description: 'Signing in with OAuth on Safari 18 goes back to the login page every time.',
  },
  {
    project: 'immich',
    category: 'correction',
    title: 'Wrong time zone for photos without offset',
    description: 'Photos from my older camera have no offset tag and end up in UTC.',
    kind: 'datetime',
    data: newDateTime({
      fileName: 'P1010427.jpg',
      tags: { DateTimeOriginal: '2026:05:17 18:40:09', Make: 'Panasonic' },
      createdAt: '2026-05-17T22:40:09Z',
      result: {
        dateTimeOriginal: '2026-05-17T18:40:09Z',
        localDateTime: '2026-05-17T18:40:09Z',
        timeZone: 'UTC',
        dateSource: 'DateTimeOriginal',
      },
      expected: { localDateTime: '2026-05-17T18:40:09', timeZone: 'America/Toronto' },
    }),
  },
  {
    project: 'futo-notes',
    category: 'feature',
    title: 'Markdown tables',
    description: 'Tables in markdown render as plain text. Please support them.',
  },
  {
    project: 'immich',
    category: 'question',
    title: 'How do I reset the admin password?',
    description: 'I lost the admin password and there is no email set up.',
  },
  {
    project: 'immich',
    category: 'bug',
    title: 'Storage template moves files twice',
    description: 'After changing the storage template each file was moved, then moved again to the old path.',
  },
  {
    project: 'futo-notes',
    category: 'bug',
    title: 'Lost formatting after undo',
    description: 'Undo removes bold and italic from the whole paragraph, not just the last change.',
  },
  {
    project: 'immich',
    category: 'feature',
    title: 'Show the camera lens in the info panel',
    description: 'The lens model is in the EXIF data but the info panel only shows the camera.',
  },
  {
    project: 'immich',
    category: 'other',
    title: 'Feedback from immich-web',
    description: 'The link to the reverse proxy guide in the settings page returns 404.',
  },
  {
    project: 'futo-notes',
    category: 'bug',
    title: 'Notes list scrolls to the top after saving',
    description: 'Every save jumps the list back to the top.',
  },
  {
    project: 'immich',
    category: 'bug',
    title: 'Bug from immich-ios',
    description: 'Videos in a slideshow are skipped instead of played.',
  },
  {
    project: 'immich',
    category: 'correction',
    title: 'Missing state for photos from Sydney',
    description: 'The state is empty. City and country are fine.',
    kind: 'geocoding',
    data: newGeocoding(
      [-33.8568, 151.2153],
      ['Sydney', null, 'Australia'],
      ['Sydney', 'New South Wales', 'Australia'],
      null,
    ),
  },
  {
    project: 'immich',
    category: 'feature',
    title: 'Folder view on mobile',
    description: 'The folder view exists on the web but not in the mobile app.',
  },
  { project: 'futo-notes', category: 'other', title: 'x', description: 'x' },
  {
    project: 'immich',
    category: 'bug',
    title: 'Server crashes during thumbnail generation on Raspberry Pi',
    description:
      'The server restarts when generating thumbnails for RAW files on a Pi 5 with 4 GB of memory.\n\nLogs show it running out of memory just before.',
    files: [serverLog, kernelLog],
  },
  {
    project: 'immich',
    category: 'question',
    title: 'Question from immich-web',
    description: "I want a second server at my parents' house reading the same photos.",
  },
  {
    project: 'futo-notes',
    category: 'feature',
    title: 'Reminders',
    description: 'Let me set a reminder on a note for a date and time.',
  },
  {
    project: 'immich',
    category: 'bug',
    title: 'Bug from immich-ios',
    description: 'Downloading an album as a zip leaves out about a third of the photos.',
  },
  {
    project: 'immich',
    category: 'bug',
    title: 'Trash empties earlier than the setting',
    description: 'Trash is set to 30 days but items disappear after a week.',
  },
  {
    project: 'futo-notes',
    category: 'question',
    title: 'Is there end-to-end encryption?',
    description: 'Are notes encrypted before they leave my phone?',
  },
];

const closeReasons = [
  null,
  null,
  'resolved',
  null,
  'spam',
  null,
  'resolved',
  null,
  'duplicate',
  null,
  'resolved',
  'not-planned',
  null,
] as const;
const platforms = ['web', 'android', 'ios', 'desktop', 'server', 'other', null] as const;
const versions = ['2.4.0', '2.3.1', '1.9.2', null] as const;
const links = [
  'https://github.com/immich-app/immich/issues/24498',
  'https://github.com/immich-app/immich/pull/24512',
  'https://github.com/immich-app/immich/commit/4f1c2e9b7a60d35e8c91f2ab6d7e03c5b8a4917d',
  null,
] as const;
const closeNotes = { resolved: 'Fixed in', duplicate: 'Same as', 'not-planned': 'Not planned, see', spam: null };
const emails = ['sam@example.com', null, 'lee.morgan@example.org', null, null] as const;

const addresses = [
  '198.51.100.7',
  '203.0.113.9',
  '198.51.100.7',
  '2001:db8:4a::1',
  null,
  '198.51.100.7',
  '192.0.2.41',
  '2001:db8:85a3:8d3:1319:8a2e:370:7348',
] as const;

const recentCount = 12;

const hour = 60 * 60 * 1000;
const day = 24 * hour;

export const newSample = () => {
  const now = Date.now();

  const rows = reports.map((report, position) => {
    const createdMs = now - 14 * day + Math.round((position / reports.length) * 14 * day);
    const closeReason = pick(closeReasons, position);
    const closedMs = closeReason === null ? null : Math.min(now, createdMs + day / 3);
    const closeNote = closeReason && closeNotes[closeReason];
    const link = pick(links, position);
    const isRecent = position >= reports.length - recentCount;
    const isRead = isRecent ? position % 4 === 0 : position % 11 !== 0;
    return {
      id: v7({ msecs: createdMs }),
      ...report,
      platform: pick(platforms, position),
      appVersion: report.project === 'immich' ? pick(versions, position) : null,
      contactEmail: pick(emails, position),
      traceId: position % 4 === 0 ? `trace-${position.toString(16).padStart(6, '0')}` : null,
      clientIp: pick(addresses, position),
      status: closeReason === null ? 'open' : 'closed',
      closeReason,
      createdAt: new Date(createdMs).toISOString(),
      closedAt: closedMs === null ? null : new Date(closedMs).toISOString(),
      closeComment: closeNote && link ? `${closeNote} ${link}` : null,
      readAt: isRead ? new Date(closedMs ?? Math.min(now, createdMs + day / 4)).toISOString() : null,
      updatedAt: new Date(closedMs ?? createdMs).toISOString(),
    };
  });

  const attachments = rows.flatMap(({ id, files = [], createdAt }) =>
    files.map((file) => ({
      feedbackId: id,
      id: v7(),
      createdAt,
      size: new TextEncoder().encode(file.body).length,
      ...file,
    })),
  );

  const comments = rows.flatMap((row) => [
    ...(row.comments ?? []).map(({ author, hoursLater, body }) =>
      toComment(row.id, author, body, Date.parse(row.createdAt) + hoursLater * hour),
    ),
    ...(row.closeComment && row.closedAt
      ? [toComment(row.id, 'riley', row.closeComment, Date.parse(row.closedAt))]
      : []),
  ]);

  const sampleKey = [
    sampleKeyId,
    sampleKeyName,
    `sample-${v7()}`,
    JSON.stringify(['feedback.read', 'feedback.update', 'comment.create']),
    new Date(now - 3 * day).toISOString(),
    'staff-admin',
    'Avery Admin',
  ];

  const byUpdate = rows.toSorted((a, b) => a.updatedAt.localeCompare(b.updatedAt) || a.id.localeCompare(b.id));
  const temporarySeqs = new Map(byUpdate.map(({ id }, index) => [id, index - rows.length]));

  const statements = [
    ...rows.map((row) => {
      const values = [
        row.id,
        row.project,
        row.kind ?? null,
        row.category,
        row.title,
        row.description,
        row.appVersion,
        row.platform,
        row.contactEmail,
        row.traceId,
        row.clientIp,
        row.status,
        row.closeReason,
        row.closedAt,
        row.readAt,
        row.createdAt,
        row.updatedAt,
      ].map((value) => text(value));
      return `INSERT INTO feedback (id, project, kind, category, title, description, app_version, platform, contact_email, trace_id, client_ip, status, close_reason, closed_at, read_at, created_at, updated_at, update_seq) VALUES (${values.join(', ')}, ${temporarySeqs.get(row.id)});`;
    }),
    `UPDATE feedback SET update_seq = update_seq + ${rows.length + 1} + MAX(0, (SELECT MAX(update_seq) FROM feedback)) WHERE update_seq < 0;`,
    ...attachments.map(
      ({ feedbackId, id, fileName, size, createdAt }) =>
        `INSERT INTO attachment (feedback_id, id, file_name, content_type, size, created_at) VALUES (${text(feedbackId)}, ${text(id)}, ${text(fileName)}, 'text/plain', ${size}, ${text(createdAt)});`,
    ),
    ...comments.map(({ id, feedbackId, author, body, createdAt }) => {
      const values = [id, feedbackId, author.type, author.id, author.name, body, createdAt].map((value) => text(value));
      return `INSERT INTO comment (id, feedback_id, author_type, author_id, author_name, body, created_at) VALUES (${values.join(', ')});`;
    }),
    `INSERT OR REPLACE INTO api_key (id, name, key_hash, permissions, created_at, created_by_id, created_by_name) VALUES (${sampleKey.map((value) => text(value)).join(', ')});`,
    `${searchIndexSql};`,
  ];

  const objects: StoredObject[] = [
    ...rows
      .filter(({ data }) => data)
      .map(({ id, data }) => ({
        key: `feedback/${id}/data.json`,
        body: JSON.stringify(data),
        contentType: 'application/json',
      })),
    ...attachments.map(({ feedbackId, id, body }) => ({
      key: `feedback/${feedbackId}/${id}`,
      body,
      contentType: 'text/plain',
    })),
  ];

  return { statements, objects };
};

const text = (value: string | null) => (value === null ? 'NULL' : `'${value.replaceAll("'", "''")}'`);

const pick = <T>(values: readonly T[], index: number) => values[index % values.length];

const toComment = (feedbackId: string, author: keyof typeof commentAuthors, body: string, createdMs: number) => ({
  feedbackId,
  id: v7({ msecs: createdMs }),
  author: commentAuthors[author],
  body,
  createdAt: new Date(createdMs).toISOString(),
});
