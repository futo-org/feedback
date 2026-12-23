import { z } from 'zod';
import { Constants } from '../constants.js';
import { CorrectionPart, FieldType } from '../enum.js';
import { defineKind } from './definition.js';

const { Correction } = Constants;

type FieldBase = { id: string; label: string; isRequired: boolean };

type NumberField = FieldBase & { type: FieldType.Number; min: number; max: number };

type TextField = FieldBase & { type: FieldType.Text; maxLength: number };

export type KindField = NumberField | TextField;

type OptionalField = KindField & { isRequired: false };

type FieldValue = string | number | null;

export type FieldValues = Record<string, FieldValue>;

export type FieldGroup = { part: CorrectionPart; label: string; fields: KindField[] };

const toolSchema = z.strictObject({
  name: z.string().min(1).max(Correction.ToolNameMaxLength),
  version: z.string().min(1).max(Correction.ToolVersionMaxLength).nullable(),
  build: z.string().min(1).max(Correction.ToolBuildMaxLength).nullable(),
});

export type CorrectionTool = z.infer<typeof toolSchema>;

export type CorrectionData = {
  version: number;
  tool: CorrectionTool | null;
  input: FieldValues;
  actual: FieldValues;
  expected: FieldValues;
};

export type CorrectionDraft = Omit<CorrectionData, 'expected'> & { expected: FieldValues | null };

export type CorrectionForm = { groups: FieldGroup[]; draftSchema: z.ZodType<CorrectionDraft> };

type CorrectionOptions = {
  inputLabel: string;
  input: KindField[];
  result: OptionalField[];
  describe: (data: CorrectionData) => string;
};

export const defineCorrection = ({ inputLabel, input, result, describe }: CorrectionOptions) => {
  const resultSchema = toSchema(result);
  const shape = {
    version: z.literal(Correction.Version),
    tool: toolSchema.nullable(),
    input: toSchema(input),
    actual: resultSchema,
  };

  return defineKind<CorrectionData>({
    schema: z
      .strictObject({
        ...shape,
        expected: resultSchema.refine(hasValue, { error: Correction.EmptyExpected, abort: true }),
      })
      .refine(({ actual, expected }) => result.some(({ id }) => actual[id] !== expected[id]), {
        error: Correction.SameExpected,
        path: [CorrectionPart.Expected],
      }),
    form: {
      groups: [
        { part: CorrectionPart.Input, label: inputLabel, fields: input },
        { part: CorrectionPart.Actual, label: 'Actual', fields: result },
        { part: CorrectionPart.Expected, label: 'Expected', fields: result },
      ],
      draftSchema: z.strictObject({ ...shape, expected: resultSchema.nullable().default(null) }),
    },
    describe,
    summarize: (data) => ({
      comparison: result.map(({ id, label }) => ({
        label,
        actual: toText(data.actual[id]),
        expected: toText(data.expected[id]),
      })),
      rows: [...toToolRows(data.tool), ...input.map(({ id, label }) => ({ label, value: toText(data.input[id]) }))],
    }),
  });
};

const toSchema = (fields: KindField[]) =>
  z.strictObject(Object.fromEntries(fields.map((field) => [field.id, toFieldSchema(field)])));

const toFieldSchema = (field: KindField): z.ZodType<FieldValue> => {
  const schema =
    field.type === FieldType.Number
      ? z.number().min(field.min).max(field.max)
      : z.string().trim().min(1).max(field.maxLength);
  return field.isRequired ? schema : schema.nullable();
};

const hasValue = (values: FieldValues) => Object.values(values).some((value) => value !== null);

const toToolRows = (tool: CorrectionTool | null) =>
  tool
    ? [
        { label: 'Tool', value: tool.name },
        { label: 'Version', value: tool.version },
        { label: 'Build', value: tool.build },
      ]
    : [];

const toText = (value: FieldValue) => (value === null ? null : String(value));
