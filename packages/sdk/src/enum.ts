export enum Category {
  Bug = 'bug',
  Feature = 'feature',
  Improvement = 'improvement',
  Question = 'question',
  Correction = 'correction',
  ThankYou = 'thank-you',
  Other = 'other',
}

export enum Platform {
  Web = 'web',
  Android = 'android',
  Ios = 'ios',
  Desktop = 'desktop',
  Server = 'server',
  Other = 'other',
}

export enum FieldType {
  Text = 'text',
  Number = 'number',
}

export enum CorrectionPart {
  Input = 'input',
  Actual = 'actual',
  Expected = 'expected',
}

export enum Verdict {
  NewCorrect = 'new-correct',
  PreviousCorrect = 'previous-correct',
  BothWrong = 'both-wrong',
}

export enum Confidence {
  High = 'high',
  Medium = 'medium',
  Low = 'low',
  None = 'none',
}

export enum Theme {
  Light = 'light',
  Dark = 'dark',
}

export enum HandoffError {
  NotBase64Url = 'not-base64url',
  Damaged = 'damaged',
  TooLarge = 'too-large',
  NotJson = 'not-json',
  WrongShape = 'wrong-shape',
  UnknownVersion = 'unknown-version',
}

export enum LoginPrompt {
  SelectAccount = 'select_account',
}

export enum SignInFailure {
  NoAccess = 'no-access',
  Expired = 'expired',
  Failed = 'failed',
  Unavailable = 'unavailable',
  RateLimited = 'rate-limited',
}

export enum UserRole {
  Admin = 'admin',
}

export enum FeedbackStatus {
  Open = 'open',
  Closed = 'closed',
}

export enum CloseReason {
  Resolved = 'resolved',
  NotPlanned = 'not-planned',
  Duplicate = 'duplicate',
  Spam = 'spam',
}

export enum FeedbackOrder {
  Newest = 'newest',
  Updated = 'updated',
}

export enum Permission {
  FeedbackRead = 'feedback.read',
  FeedbackUpdate = 'feedback.update',
  CommentCreate = 'comment.create',
  ContactRead = 'contact.read',
  IpRead = 'ip.read',
  AttachmentRead = 'attachment.read',
}

export enum CommentAuthorType {
  Admin = 'admin',
  ApiKey = 'api-key',
}

export enum AttachmentProblem {
  Empty = 'Empty',
  TooLarge = 'TooLarge',
  NotAllowed = 'NotAllowed',
}

export enum AttachmentType {
  Png = 'image/png',
  Jpeg = 'image/jpeg',
  Webp = 'image/webp',
  Text = 'text/plain',
}
