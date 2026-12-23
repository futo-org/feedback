import {
  AttachmentProblem,
  Category,
  CloseReason,
  CommentAuthorType,
  CorrectionPart,
  FeedbackStatus,
  Permission,
  LoginPrompt,
  Platform,
  Constants as Sdk,
  SignInFailure,
  UserRole,
} from '@futo-org/feedback-sdk';
import { ThemePreference } from '@immich/ui';
import type { Color } from '@immich/ui';
import {
  mdiAccountOutline,
  mdiAlertOctagon,
  mdiArrowUpCircle,
  mdiBug,
  mdiCheckCircle,
  mdiContentCopy,
  mdiDotsHorizontalCircle,
  mdiHeart,
  mdiHelpCircle,
  mdiKeyVariant,
  mdiLightbulb,
  mdiMinusCircle,
  mdiRecordCircleOutline,
  mdiSwapHorizontalBold,
} from '@mdi/js';
import { TurnstileStatus } from './enums.js';

type Visual = { icon: string; color: Color };

const Http = {
  TemporaryRedirect: 307,
  BadRequest: 400,
  Unauthorized: 401,
  Forbidden: 403,
  NotFound: 404,
  PayloadTooLarge: 413,
  TooManyRequests: 429,
  InternalServerError: 500,
  ServiceUnavailable: 503,
};

const SignInPath = '/v1/auth/login';

const TryAgain = { label: 'Try again', href: SignInPath };

const MiB = 1024 * 1024;

export const Constants = {
  ProjectParam: 'project',
  UnsetOption: 'unset' as const,
  OptionalLabel: (label: string) => `${label} (optional)`,
  FormFields: [
    'project',
    'category',
    'title',
    'description',
    'appVersion',
    'platform',
    'contactEmail',
    'kind',
  ] as const,
  FileName: {
    TailLength: 12,
  },
  Turnstile: {
    ScriptUrl: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
    LoadTimeoutMs: 15_000,
    NoticeDelayMs: 1000,
    Retry: 'Try again',
    StatusMessages: new Map([
      [TurnstileStatus.Waiting, 'Waiting for the spam check. You can send once it passes.'],
      [TurnstileStatus.Expired, 'The spam check expired. Complete it again.'],
      [TurnstileStatus.TimedOut, 'The spam check timed out. Complete it again.'],
      [
        TurnstileStatus.Failed,
        'The spam check could not load. Check your connection or content blocker, then try again.',
      ],
    ]),
  },
  Attachments: {
    Label: 'Attachments',
    Description: `Up to ${Sdk.Attachment.MaxCount} files, ${Sdk.Attachment.MaxBytes / MiB} MiB each: PNG, JPEG, WebP or plain text.`,
    TextExtensions: ['.txt', '.log'],
    Choose: 'Choose files',
    Drop: 'or drop them here',
    Remove: 'Remove',
    Problems: {
      [AttachmentProblem.Empty]: 'Empty file',
      [AttachmentProblem.TooLarge]: `Larger than ${Sdk.Attachment.MaxBytes / MiB} MiB`,
      [AttachmentProblem.NotAllowed]: 'Not a PNG, JPEG, WebP or text file',
    } satisfies Record<AttachmentProblem, string>,
    TooMany: `At most ${Sdk.Attachment.MaxCount} files`,
  },
  Handoff: {
    Invalid: 'This link could not be read, so nothing was filled in. You can still describe the problem below.',
    FilledIn: (source: string, isCorrection: boolean) =>
      `Filled in by ${source}. Check it, ${isCorrection ? 'enter what you expected' : 'add what is missing'} and send.`,
    HiddenValues: (values: string[]) => `Also sent: ${values.join(', ')}.`,
    LocationNotice:
      'The attached data includes coordinates or place names. Turn this on to send the report without them.',
  },
  DataText: {
    HighlightMaxLength: 50_000,
    HighlightMaxRun: 500,
    IndentMaxLength: 300_000,
    RunSeparator: /[^\w$]+/,
  },
  Correction: {
    DataPath: 'data' as const,
    ExpectedPath: `data.${CorrectionPart.Expected}` as const,
    GroupDescriptions: {
      [CorrectionPart.Input]: null,
      [CorrectionPart.Actual]: 'Leave empty what it did not return.',
      [CorrectionPart.Expected]: 'Fill in at least one. Include the parts it got right.',
    } satisfies Record<CorrectionPart, string | null>,
    MissingValue: '—',
  },
  ErrorHeadings: new Map([
    [Http.Forbidden, 'No access'],
    [Http.NotFound, 'Page not found'],
  ]),
  SignInFailures: {
    [SignInFailure.NoAccess]: {
      heading: 'No access',
      message:
        'You are signed in, but this account cannot use feedback admin. Ask for the feedback-admin role, or use an account that has it.',
      action: { label: 'Sign in with another account', href: `${SignInPath}?prompt=${LoginPrompt.SelectAccount}` },
    },
    [SignInFailure.Expired]: {
      heading: 'Sign-in expired',
      message: 'Signing in took too long, or it started in another browser.',
      action: TryAgain,
    },
    [SignInFailure.Failed]: {
      heading: 'Sign-in failed',
      message: 'Something went wrong while signing you in.',
      action: TryAgain,
    },
    [SignInFailure.Unavailable]: {
      heading: 'Sign-in unavailable',
      message: 'The sign-in service cannot be reached right now. Wait a few minutes, then try again.',
      action: TryAgain,
    },
    [SignInFailure.RateLimited]: {
      heading: 'Too many sign-ins',
      message: 'Too many sign-in attempts came from your network. Wait a minute, then try again.',
      action: TryAgain,
    },
  } satisfies Record<SignInFailure, { heading: string; message: string; action: { label: string; href: string } }>,
  Http,
  CategoryLabels: {
    [Category.Bug]: 'Bug',
    [Category.Feature]: 'Feature request',
    [Category.Improvement]: 'Improvement',
    [Category.Question]: 'Question',
    [Category.Correction]: 'Correction',
    [Category.ThankYou]: 'Thank you',
    [Category.Other]: 'Other',
  } satisfies Record<Category, string>,
  CategoryHint: 'Something confusing? Choose Improvement.',
  CategoryVisuals: {
    [Category.Bug]: { icon: mdiBug, color: 'danger' },
    [Category.Feature]: { icon: mdiLightbulb, color: 'warning' },
    [Category.Improvement]: { icon: mdiArrowUpCircle, color: 'warning' },
    [Category.Question]: { icon: mdiHelpCircle, color: 'info' },
    [Category.Correction]: { icon: mdiSwapHorizontalBold, color: 'success' },
    [Category.ThankYou]: { icon: mdiHeart, color: 'primary' },
    [Category.Other]: { icon: mdiDotsHorizontalCircle, color: 'secondary' },
  } satisfies Record<Category, Visual>,
  PlatformLabels: {
    [Platform.Web]: 'Web',
    [Platform.Android]: 'Android',
    [Platform.Ios]: 'iOS',
    [Platform.Desktop]: 'Desktop',
    [Platform.Server]: 'Server',
    [Platform.Other]: 'Other',
  } satisfies Record<Platform, string>,
  StatusLabels: {
    [FeedbackStatus.Open]: 'Open',
    [FeedbackStatus.Closed]: 'Closed',
  } satisfies Record<FeedbackStatus, string>,
  CloseReasonLabels: {
    [CloseReason.Resolved]: 'Resolved',
    [CloseReason.NotPlanned]: 'Not planned',
    [CloseReason.Duplicate]: 'Duplicate',
    [CloseReason.Spam]: 'Spam',
  } satisfies Record<CloseReason, string>,
  OpenVisual: { icon: mdiRecordCircleOutline, color: 'success' } satisfies Visual,
  CloseReasonVisuals: {
    [CloseReason.Resolved]: { icon: mdiCheckCircle, color: 'primary' },
    [CloseReason.NotPlanned]: { icon: mdiMinusCircle, color: 'secondary' },
    [CloseReason.Duplicate]: { icon: mdiContentCopy, color: 'secondary' },
    [CloseReason.Spam]: { icon: mdiAlertOctagon, color: 'danger' },
  } satisfies Record<CloseReason, Visual>,
  IconColorClasses: {
    primary: 'text-primary',
    secondary: 'text-light-700',
    success: 'text-success-700',
    danger: 'text-danger-700',
    warning: 'text-warning-700',
    info: 'text-info-700',
  } satisfies Record<Color, string>,
  BlockColorClasses: {
    primary: 'bg-primary-100',
    secondary: 'bg-light-300',
    success: 'bg-success-100',
    danger: 'bg-danger-100',
    warning: 'bg-warning-100',
    info: 'bg-info-100',
  } satisfies Record<Color, string>,
  CommentAuthorLabels: {
    [CommentAuthorType.Admin]: 'Admin',
    [CommentAuthorType.ApiKey]: 'API key',
  } satisfies Record<CommentAuthorType, string>,
  CommentAuthorIcons: {
    [CommentAuthorType.Admin]: mdiAccountOutline,
    [CommentAuthorType.ApiKey]: mdiKeyVariant,
  } satisfies Record<CommentAuthorType, string>,
  RoleLabels: {
    [UserRole.Admin]: 'Admin',
  } satisfies Record<UserRole, string>,
  ThemeLabels: {
    [ThemePreference.Light]: 'Light',
    [ThemePreference.Dark]: 'Dark',
    [ThemePreference.System]: 'System',
  } satisfies Record<ThemePreference, string>,
  Permissions: [
    { value: Permission.FeedbackRead, label: 'Read reports', description: 'Search and open feedback reports' },
    {
      value: Permission.FeedbackUpdate,
      label: 'Update status',
      description: 'Close and reopen reports, and mark them read (needs Read reports)',
    },
    {
      value: Permission.CommentCreate,
      label: 'Add comments',
      description: 'Comment on reports (needs Read reports)',
    },
    {
      value: Permission.ContactRead,
      label: 'See contact emails',
      description: 'Include the email a reporter left (needs Read reports)',
    },
    {
      value: Permission.IpRead,
      label: 'See IP addresses',
      description: 'Include the address a report came from (needs Read reports)',
    },
    {
      value: Permission.AttachmentRead,
      label: 'Download attachments',
      description: 'Fetch the files of a report (needs Read reports)',
    },
  ] satisfies { value: Permission; label: string; description: string }[],
  Build: {
    CommitUrl: 'https://github.com/futo-org/feedback/commit',
    ShortCommitLength: 7,
  },
  Admin: {
    BasePath: '/admin',
    SignInPath,
    FeedbackPath: '/admin/feedback',
    ProjectsPath: '/admin/projects',
    SettingsPath: '/admin/settings',
    AnyOption: 'any',
    CursorParam: 'cursor',
    ShortIdLength: 8,
    FreshMs: 10_000,
    MenuFadeMs: 100,
    Excerpt: { MaxLength: 80, Ellipsis: '…', TrailingPunctuation: /[,;:]$/ },
    LinkPattern: /https?:\/\/[^\s<>"']+/gi,
    LinkEnding: /[.,;:!?)\]]+$/,
    GitHub: {
      Host: 'github.com',
      IssuePath: /^\/(?<repository>[^/]+\/[^/]+)\/(?:issues|pull)\/(?<number>\d+)(?:\/|$)/,
      CommitPath: /^\/(?<repository>[^/]+\/[^/]+)\/commit\/(?<hash>[\da-f]{7})[\da-f]*(?:\/|$)/,
      NewIssue: { MaxHrefLength: 6000, CutLength: 100 },
    },
    ListClass: 'flex flex-col gap-2 max-sm:-mx-4 max-sm:gap-px',
    WideScreenQuery: 'min-width: 640px',
  },
  ServerMessages: {
    UnknownProject: 'Unknown project',
  },
  Failures: {
    UnknownProject: 'This project does not accept feedback anymore. Reload the page and choose another project.',
    Network: 'Could not reach the feedback service. Check your connection, then send again.',
    Unknown: 'Something went wrong. Try again.',
    NotAccepted: 'The report was not accepted',
    ByStatus: new Map([
      [Http.Forbidden, 'Verification failed. Complete the check again, then send.'],
      [Http.PayloadTooLarge, 'The report is too large. Shorten the description, then send again.'],
      [Http.TooManyRequests, 'Too many reports from your network. Wait a minute, then send again.'],
      [Http.ServiceUnavailable, 'Reports cannot be sent right now. Try again in a few minutes.'],
    ]),
  },
  FieldMessages: {
    Required: 'Required',
    Email: 'Not a valid email address',
    AtLeast: (count: number) => `At least ${count} characters`,
    AtMost: (count: number) => `At most ${count} characters`,
    NumberBetween: (min: number, max: number) => `A number from ${min} to ${max}`,
    PermissionRequired: 'Choose at least one permission',
  },
};
