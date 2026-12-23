import type { z } from 'zod';
import type { CorrectionForm } from './correction.js';

type SummaryRow = { label: string; value: string | null };

type ComparedField = { label: string; actual: string | null; expected: string | null };

export type KindSummary = { comparison: ComparedField[]; rows: SummaryRow[] };

export type KindDefinition = {
  schema: z.ZodType;
  form: CorrectionForm | null;
  hasLocation: (data: unknown) => boolean;
  removeLocation: (data: unknown) => unknown;
  describe: ((data: unknown) => string) | null;
  summarize: (data: unknown) => KindSummary | null;
};

type KindOptions<T> = {
  schema: z.ZodType<T>;
  form?: CorrectionForm;
  location?: { has: (data: T) => boolean; remove: (data: T) => T };
  describe?: (data: T) => string;
  summarize: (data: T) => KindSummary;
};

export const defineKind = <T>({ schema, form, location, describe, summarize }: KindOptions<T>): KindDefinition => ({
  schema,
  form: form ?? null,
  hasLocation: (data) => location?.has(schema.parse(data)) ?? false,
  removeLocation: (data) => (location ? location.remove(schema.parse(data)) : data),
  describe: describe ? (data) => describe(schema.parse(data)) : null,
  summarize: (data) => {
    const parsed = schema.safeParse(data);
    return parsed.success ? summarize(parsed.data) : null;
  },
});
