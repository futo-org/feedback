import {
  LoginPrompt,
  type AuthStatusResponseDto,
  type AuthUserResponseDto,
  type Permission,
  type UserRole,
} from '@futo-org/feedback-sdk';
import { z } from 'zod';
import type { AuthType } from '../enum.js';

export const loginQuerySchema = z.object({
  returnTo: z.string().optional().catch(undefined),
  prompt: z.enum(LoginPrompt).optional().catch(undefined),
});

export const loginStateSchema = z.object({
  state: z.string().min(1),
  nonce: z.string().min(1),
  codeVerifier: z.string().min(1),
  returnTo: z.string().startsWith('/'),
});

export type LoginQueryDto = z.infer<typeof loginQuerySchema>;

export type LoginStateDto = z.infer<typeof loginStateSchema>;

export type SessionAuthDto = {
  type: AuthType.Session;
  user: AuthUserResponseDto;
  role: UserRole;
  permissions: Permission[];
};

type ApiKeyAuthDto = {
  type: AuthType.ApiKey;
  apiKey: { id: string; name: string };
  permissions: Permission[];
};

export type AuthDto = SessionAuthDto | ApiKeyAuthDto;

export const mapAuthStatus = ({ user, role }: SessionAuthDto): AuthStatusResponseDto => ({ user, role });
