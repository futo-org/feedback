import { DateTime } from 'luxon';
import { z } from 'zod';
import { Constants } from '../constants.js';
import { Confidence, Verdict } from '../enum.js';
import { defineKind, type KindSummary } from './definition.js';

const { Correction, ImmichDateTime, Iso } = Constants;

const dateTime = z.iso.datetime({ offset: true });

const localDateTime = z.iso
  .datetime({ local: true })
  .refine((value) => !value.endsWith(Iso.UtcDesignator), 'Expected a local datetime without an offset');

const timeZone = z.string().min(1).max(ImmichDateTime.TimeZoneMaxLength).nullable();

const source = z.string().min(1).max(ImmichDateTime.SourceMaxLength).nullable();

const confidence = z.enum(Confidence).nullable();

const tags = z
  .record(z.string().max(ImmichDateTime.TagNameMaxLength), z.json())
  .refine(
    (value) => Object.keys(value).length <= ImmichDateTime.TagsMaxEntries,
    `Expected at most ${ImmichDateTime.TagsMaxEntries} tags`,
  );

const evidence = z.strictObject({
  tags,
  sidecarTags: tags.nullable(),
  file: z.strictObject({ createdAt: dateTime, modifiedAt: dateTime, birthtime: dateTime.nullable() }),
});

const result = z.strictObject({
  engine: z.string().min(1).max(ImmichDateTime.EngineMaxLength),
  dateTimeOriginal: dateTime,
  localDateTime: dateTime,
  timeZone,
  dateSource: source,
  timeZoneSource: source,
  dateConfidence: confidence,
  timeZoneConfidence: confidence,
});

const previous = z.strictObject({ dateTimeOriginal: dateTime, localDateTime: dateTime, timeZone });

const expected = z.strictObject({ localDateTime, timeZone });

export const immichDateTimeSchema = z
  .strictObject({
    version: z.literal(ImmichDateTime.Version),
    fileName: z.string().min(1).max(ImmichDateTime.FileNameMaxLength),
    fileType: z.string().min(1).max(ImmichDateTime.FileTypeMaxLength).nullable(),
    evidence,
    result: result.nullable(),
    previous: previous.nullable(),
    verdict: z.enum(Verdict),
    expected: expected.nullable(),
  })
  .refine((data) => data.verdict !== Verdict.BothWrong || data.expected !== null, {
    message: 'Expected is required when both are wrong',
    path: ['expected'],
  });

export type ImmichDateTimeData = z.infer<typeof immichDateTimeSchema>;

type Side = ImmichDateTimeData['expected'];

type Tags = ImmichDateTimeData['evidence']['tags'];

export const withoutLocationTags = (data: ImmichDateTimeData): ImmichDateTimeData => ({
  ...data,
  evidence: {
    ...data.evidence,
    tags: omitLocationTags(data.evidence.tags),
    sidecarTags: data.evidence.sidecarTags === null ? null : omitLocationTags(data.evidence.sidecarTags),
  },
});

const hasLocationTags = ({ evidence }: ImmichDateTimeData) =>
  [evidence.tags, evidence.sidecarTags ?? {}].some((tags) => Object.keys(tags).some((name) => isLocationTag(name)));

const describe = (data: ImmichDateTimeData) => {
  const actual = toText(data.result);
  const expected = toText(getExpected(data));
  const outcome = actual === expected ? `Actual: ${actual}, as expected.` : `Expected: ${expected}. Actual: ${actual}.`;
  return `${outcome} File: ${data.fileName}.`;
};

const summarize = (data: ImmichDateTimeData): KindSummary => {
  const { fileName, fileType, verdict, result, previous } = data;
  const expected = getExpected(data);
  return {
    comparison: [
      { label: 'Local time', actual: toLocalTime(result), expected: toLocalTime(expected) },
      { label: 'Time zone', actual: result?.timeZone ?? null, expected: expected?.timeZone ?? null },
    ],
    rows: [
      ...(result ? [{ label: 'Tool', value: result.engine }] : []),
      { label: 'File name', value: fileName },
      { label: 'File type', value: fileType },
      { label: 'Verdict', value: ImmichDateTime.VerdictLabels[verdict] },
      { label: 'Previous', value: previous && toText(previous) },
    ],
  };
};

const getExpected = ({ expected, verdict, previous, result }: ImmichDateTimeData): Side =>
  expected ?? (verdict === Verdict.PreviousCorrect ? previous : result);

const toText = (side: Side) => [toLocalTime(side), side?.timeZone].filter(Boolean).join(' ') || Correction.Nothing;

const toLocalTime = (side: Side) => {
  if (!side) {
    return null;
  }

  const time = DateTime.fromISO(side.localDateTime, { setZone: true });
  return time.toISO({ includeOffset: false, suppressMilliseconds: true })?.replace('T', ' ') ?? null;
};

const omitLocationTags = (tags: Tags): Tags =>
  Object.fromEntries(Object.entries(tags).filter(([name]) => !isLocationTag(name)));

const isLocationTag = (name: string) => {
  const { Prefixes, Suffixes, Names, Kept } = ImmichDateTime.LocationTags;
  const tag = name.slice(name.lastIndexOf(ImmichDateTime.TagGroupSeparator) + 1).toLowerCase();
  if (Kept.has(tag)) {
    return false;
  }

  return (
    Names.has(tag) ||
    Prefixes.some((prefix) => tag.startsWith(prefix)) ||
    Suffixes.some((suffix) => tag.endsWith(suffix))
  );
};

export const immichDateTime = defineKind({
  schema: immichDateTimeSchema,
  location: { has: hasLocationTags, remove: withoutLocationTags },
  describe,
  summarize,
});
