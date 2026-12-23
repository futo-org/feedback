import { z } from 'zod';
import { Constants } from './constants.js';
import { fields, optional, refineDataRequiresKind, refineRequiredFields } from './fields.js';

const { Submit } = Constants;

export const submitRequestSchema = z
  .strictObject({
    project: z.string(),
    category: fields.category,
    title: optional(fields.title),
    description: optional(fields.description),
    appVersion: optional(fields.appVersion),
    platform: optional(fields.platform),
    contactEmail: optional(z.email().max(Submit.ContactEmailMaxLength)),
    traceId: optional(z.string().min(1).max(Submit.TraceIdMaxLength)),
    kind: optional(fields.kind),
    data: optional(fields.data),
    turnstileToken: optional(z.string().min(1).max(Submit.TurnstileTokenMaxLength)),
  })
  .superRefine(refineRequiredFields, { when: () => true })
  .superRefine((value, ctx) => {
    refineDataRequiresKind(value, ctx);

    if (value.kind !== null && value.data === null) {
      ctx.addIssue({ code: 'custom', message: 'Data is required for a kind', path: ['data'] });
    }
  });

export type SubmitRequestDto = z.input<typeof submitRequestSchema>;

export type SubmitResponseDto = { id: string };
