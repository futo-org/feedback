import type { ApiKeyCreateResponseDto, ApiKeyResponseDto, Permission } from '@futo-org/feedback-sdk';

export type ApiKey = {
  id: string;
  name: string;
  permissions: Permission[];
  createdAt: string;
  createdById: string;
  createdByName: string;
};

export const mapApiKey = ({
  id,
  name,
  permissions,
  createdAt,
  createdById,
  createdByName,
}: ApiKey): ApiKeyResponseDto => ({
  id,
  name,
  permissions,
  createdAt,
  createdBy: { id: createdById, name: createdByName },
});

export const mapApiKeyCreate = (apiKey: ApiKey, secret: string): ApiKeyCreateResponseDto => ({
  ...mapApiKey(apiKey),
  secret,
});
