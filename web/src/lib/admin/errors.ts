import { FeedbackHttpError } from '@futo-org/feedback-sdk';

export type FieldErrors = Partial<Record<string, string>>;

export const getFieldErrors = (error: unknown): FieldErrors => {
  const errors = error instanceof FeedbackHttpError ? (error.body?.errors ?? []) : [];
  const fields: FieldErrors = {};
  for (const { path, message } of errors) {
    const [field] = path.split('.', 1);
    fields[field] ??= message;
  }

  return fields;
};

export const hasFieldErrors = (error: unknown) => Object.keys(getFieldErrors(error)).length > 0;
