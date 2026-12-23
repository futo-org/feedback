import type { UserRole } from './enum.js';

export type AuthUserResponseDto = { id: string; name: string; email: string };

export type AuthStatusResponseDto = { user: AuthUserResponseDto; role: UserRole };
