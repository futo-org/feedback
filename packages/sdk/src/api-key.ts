import { z } from 'zod';
import { Constants } from './constants.js';
import { Permission } from './enum.js';

const name = z.string().trim().min(1).max(Constants.ApiKey.NameMaxLength);

const permissions = z
  .array(z.enum(Permission))
  .min(1)
  .refine((values) => new Set(values).size === values.length, 'Expected unique permissions');

export const apiKeySearchQuerySchema = z.object({ id: z.string().min(1).optional() });

export type ApiKeySearchQueryDto = z.input<typeof apiKeySearchQuerySchema>;

export const apiKeyCreateRequestSchema = z.strictObject({ name, permissions });

export type ApiKeyCreateRequestDto = z.input<typeof apiKeyCreateRequestSchema>;

export const apiKeyUpdateRequestSchema = z.strictObject({ name: name.optional(), permissions: permissions.optional() });

export type ApiKeyUpdateRequestDto = z.input<typeof apiKeyUpdateRequestSchema>;

export type ApiKeyCreatorResponseDto = { id: string; name: string };

export type ApiKeyResponseDto = {
  id: string;
  name: string;
  permissions: Permission[];
  createdAt: string;
  createdBy: ApiKeyCreatorResponseDto;
};

export type ApiKeyCreateResponseDto = ApiKeyResponseDto & { secret: string };
