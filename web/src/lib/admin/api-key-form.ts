import { Constants } from '#lib/constants.js';
import type { FieldErrors } from '#lib/admin/errors.js';
import {
  Constants as SdkConstants,
  type ApiKeyCreateRequestDto,
  type ApiKeyResponseDto,
  type ApiKeyUpdateRequestDto,
  type Permission,
} from '@futo-org/feedback-sdk';

type ApiKeyForm = { name: string; permissions: Permission[] };

const permissionOrder = Constants.Permissions.map(({ value }) => value);

export const toApiKeyForm = ({ name, permissions }: Pick<ApiKeyResponseDto, 'name' | 'permissions'>): ApiKeyForm => ({
  name,
  permissions: [...permissions],
});

const getNameError = (name: string) => {
  const length = name.trim().length;
  const maxLength = SdkConstants.ApiKey.NameMaxLength;
  if (length === 0) {
    return Constants.FieldMessages.Required;
  }

  return length > maxLength ? Constants.FieldMessages.AtMost(maxLength) : undefined;
};

export const getApiKeyFormErrors = ({ name, permissions }: ApiKeyForm): FieldErrors => {
  const nameError = getNameError(name);
  return {
    ...(nameError && { name: nameError }),
    ...(permissions.length === 0 && { permissions: Constants.FieldMessages.PermissionRequired }),
  };
};

const isValid = (form: ApiKeyForm) => Object.keys(getApiKeyFormErrors(form)).length === 0;

const toSorted = (permissions: Permission[]) =>
  permissionOrder.filter((permission) => permissions.includes(permission));

export const toApiKeyCreate = (form: ApiKeyForm): ApiKeyCreateRequestDto | undefined =>
  isValid(form) ? { name: form.name.trim(), permissions: toSorted(form.permissions) } : undefined;

export const toApiKeyUpdate = (key: ApiKeyResponseDto, form: ApiKeyForm): ApiKeyUpdateRequestDto | undefined => {
  if (!isValid(form)) {
    return;
  }

  const name = form.name.trim();
  const permissions = toSorted(form.permissions);
  const isSamePermissions = permissions.join(',') === toSorted(key.permissions).join(',');
  return {
    ...(name !== key.name && { name }),
    ...(!isSamePermissions && { permissions }),
  };
};
