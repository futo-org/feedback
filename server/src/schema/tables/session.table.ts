import type { UserRole } from '@futo-org/feedback-sdk';

export type SessionTable = {
  id: string;
  tokenHash: string;
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
  expiresAt: string;
};
