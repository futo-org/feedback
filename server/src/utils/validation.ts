import type { ValidationErrorDto } from '@futo-org/feedback-sdk';
import type { z } from 'zod';
import { HttpError } from '../errors.js';

export const validate = <T extends z.ZodType>(schema: T, value: unknown): z.output<T> => {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw HttpError.validationFailed(mapValidationErrors(result.error));
  }

  return result.data;
};

export const mapValidationErrors = ({ issues }: z.ZodError, prefix: PropertyKey[] = []): ValidationErrorDto[] =>
  issues.flatMap((issue) =>
    issue.code === 'unrecognized_keys'
      ? issue.keys.map((key) => ({ path: toPath([...prefix, ...issue.path, key]), message: 'Unrecognized key' }))
      : { path: toPath([...prefix, ...issue.path]), message: issue.message },
  );

const toPath = (path: PropertyKey[]) => path.map(String).join('.');
