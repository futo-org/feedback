import type {
  ApiKeyCreateRequestDto,
  ApiKeyCreateResponseDto,
  ApiKeyResponseDto,
  ApiKeySearchQueryDto,
  ApiKeyUpdateRequestDto,
} from '@futo-org/feedback-sdk';
import { v7 } from 'uuid';
import { Constants } from '../constants.js';
import { mapApiKey, mapApiKeyCreate } from '../dtos/api-key.dto.js';
import type { SessionAuthDto } from '../dtos/auth.dto.js';
import { HttpError } from '../errors.js';
import type { ApiKeyRepository } from '../repositories/api-key.repository.js';
import type { CryptoRepository } from '../repositories/crypto.repository.js';

type Repositories = {
  apiKeyRepository: ApiKeyRepository;
  cryptoRepository: CryptoRepository;
};

export class ApiKeyService {
  constructor(private repositories: Repositories) {}

  async search(query: ApiKeySearchQueryDto): Promise<ApiKeyResponseDto[]> {
    const apiKeys = await this.repositories.apiKeyRepository.search(query);
    return apiKeys.map((apiKey) => mapApiKey(apiKey));
  }

  async create(
    { user }: SessionAuthDto,
    { name, permissions }: ApiKeyCreateRequestDto,
  ): Promise<ApiKeyCreateResponseDto> {
    const secret = `${Constants.ApiKey.SecretPrefix}${this.repositories.cryptoRepository.randomToken()}`;
    const apiKey = {
      id: v7(),
      name,
      permissions,
      createdAt: new Date().toISOString(),
      createdById: user.id,
      createdByName: user.name || user.email,
    };
    await this.repositories.apiKeyRepository.create({
      ...apiKey,
      keyHash: await this.repositories.cryptoRepository.hashSha256(secret),
    });

    return mapApiKeyCreate(apiKey, secret);
  }

  async update(id: string, request: ApiKeyUpdateRequestDto): Promise<ApiKeyResponseDto> {
    const { apiKeyRepository } = this.repositories;
    const apiKey = await (Object.keys(request).length === 0
      ? apiKeyRepository.get(id)
      : apiKeyRepository.update(id, request));
    if (!apiKey) {
      throw HttpError.apiKeyNotFound();
    }

    return mapApiKey(apiKey);
  }

  async delete(id: string) {
    const deleted = await this.repositories.apiKeyRepository.delete(id);
    if (!deleted) {
      throw HttpError.apiKeyNotFound();
    }
  }
}
