import { z } from 'zod';

const errorResponseSchema = z.object({ message: z.string() });

const validationErrorSchema = z.object({ path: z.string(), message: z.string() });

const validationErrorResponseSchema = errorResponseSchema.extend({ errors: z.array(validationErrorSchema) });

export const errorBodySchema = validationErrorResponseSchema.partial({ errors: true });

export type ErrorResponseDto = z.infer<typeof errorResponseSchema>;

export type ValidationErrorDto = z.infer<typeof validationErrorSchema>;

export type ValidationErrorResponseDto = z.infer<typeof validationErrorResponseSchema>;

export type FeedbackErrorBody = z.infer<typeof errorBodySchema>;
