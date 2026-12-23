export enum TurnstileStatus {
  Loading = 'loading',
  Waiting = 'waiting',
  Verified = 'verified',
  Expired = 'expired',
  TimedOut = 'timed-out',
  Failed = 'failed',
}

export enum HandoffStatus {
  None = 'none',
  Valid = 'valid',
  Invalid = 'invalid',
}

export enum AccessKind {
  Allowed = 'allowed',
  SignIn = 'sign-in',
  Forbidden = 'forbidden',
  Failed = 'failed',
}
