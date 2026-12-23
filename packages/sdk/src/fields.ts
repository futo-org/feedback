import { z } from 'zod';
import { Constants } from './constants.js';
import { Category, Platform } from './enum.js';
import { requiresDescription } from './kinds/index.js';

type Json = z.input<ReturnType<typeof z.json>>;

const { Submit } = Constants;

export const optional = <T extends z.ZodType>(schema: T) => schema.nullable().default(null);

export const fields = {
  category: z.enum(Category),
  title: z.string().trim().min(Submit.TitleMinLength).max(Submit.TitleMaxLength),
  description: z.string().trim().min(1).max(Submit.DescriptionMaxLength),
  appVersion: z.string().min(1).max(Submit.AppVersionMaxLength),
  platform: z.enum(Platform),
  kind: z.string().min(1),
  data: z
    .custom<Json>((value) => byteLength(value) <= Submit.DataMaxBytes, `Expected at most ${Submit.DataMaxBytes} bytes`)
    .pipe(z.json()),
};

export const refineDataRequiresKind = (
  { kind, data }: { kind: string | null; data: unknown },
  ctx: z.RefinementCtx,
) => {
  if (kind === null && data !== null) {
    ctx.addIssue({ code: 'custom', message: 'Data requires a kind', path: ['data'] });
  }
};

type RequiredFields = { project: string; category: Category; kind: string | null; description: string | null };

export const refineRequiredFields = (
  { project, category, kind, description }: RequiredFields,
  ctx: z.RefinementCtx,
) => {
  if (category === Category.Correction && kind === null) {
    ctx.addIssue({ code: 'invalid_type', expected: 'string', path: ['kind'], input: kind });
  }

  if (description === null && requiresDescription(project, kind)) {
    ctx.addIssue({ code: 'invalid_type', expected: 'string', path: ['description'], input: description });
  }
};

const byteLength = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).byteLength;
