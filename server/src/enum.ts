export enum Environment {
  Development = 'development',
  Dev = 'dev',
  Prod = 'prod',
}

export enum Verification {
  Verified = 'verified',
  Rejected = 'rejected',
  Unavailable = 'unavailable',
}

export enum IssuerFailure {
  Rejected = 'rejected',
  Unavailable = 'unavailable',
}

export enum AuthType {
  Session = 'session',
  ApiKey = 'api-key',
}

export enum IntakeLane {
  Intake = 'intake',
  DeadLetter = 'dead_letter',
}

export enum Dependency {
  D1 = 'd1',
  R2 = 'r2',
  Queue = 'queue',
  Issuer = 'issuer',
}

export enum PurgedResource {
  Report = 'report',
  Object = 'object',
}

export enum IntakeOutcome {
  Stored = 'stored',
  Retried = 'retried',
  Unreadable = 'unreadable',
}
