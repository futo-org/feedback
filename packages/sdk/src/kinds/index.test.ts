import { describe, expect, it } from 'vitest';
import { Verdict } from '../enum.js';
import { immichDateTimeSchema, type ImmichDateTimeData } from './immich-datetime.js';
import { findKind } from './index.js';

const newData = (tags: Record<string, string | number>, sidecarTags: Record<string, string> | null = null) =>
  ({
    version: 1,
    fileName: 'IMG_0001.jpg',
    fileType: null,
    evidence: {
      tags: { DateTimeOriginal: '2024:06:01 14:30:00', ...tags },
      sidecarTags,
      file: { createdAt: '2024-06-01T12:30:00Z', modifiedAt: '2024-06-01T12:30:00Z', birthtime: null },
    },
    result: null,
    previous: null,
    verdict: Verdict.NewCorrect,
    expected: null,
  }) satisfies ImmichDateTimeData;

describe(findKind.name, () => {
  it('finds a registered kind', () => {
    expect(findKind('immich', 'datetime')?.schema).toBe(immichDateTimeSchema);
  });

  it.each([
    { project: 'futo-notes', kind: 'datetime' },
    { project: 'immich', kind: 'unknown' },
    { project: 'immich', kind: 'constructor' },
    { project: 'toString', kind: 'call' },
  ])('finds nothing for $project/$kind', ({ project, kind }) => {
    expect(findKind(project, kind)).toBeNull();
  });
});

describe('immich/datetime', () => {
  const sut = findKind('immich', 'datetime')!;

  it.each([
    { title: 'GPS tags', data: newData({ GPSLatitude: 48.8584 }), expected: true },
    {
      title: 'a geolocation tag in the sidecar',
      data: newData({}, { GeolocationPosition: '48.86, 2.29' }),
      expected: true,
    },
    { title: 'only GPSCoordinates', data: newData({ GPSCoordinates: '48.8584 2.2945 35' }), expected: true },
    { title: 'only a place name', data: newData({ 'XMP:City': 'Paris' }), expected: true },
    { title: 'only the time from GPS', data: newData({ GPSDateStamp: '2024:06:01' }), expected: false },
    { title: 'no location tags', data: newData({ Make: 'Canon' }, { Model: 'R5' }), expected: false },
  ])('detects location with $title: $expected', ({ data, expected }) => {
    expect(sut.hasLocation(data)).toBe(expected);
  });

  it('removes location tags', () => {
    const data = newData({ GPSLatitude: 48.8584, Make: 'Canon' }, { GPSPosition: '48.8584 2.2945' });

    expect(sut.removeLocation(data)).toEqual(newData({ Make: 'Canon' }, {}));
  });

  it('has no form', () => {
    expect(sut.form).toBeNull();
  });

  const paris = {
    engine: '@immich/exif 0.1.0',
    dateTimeOriginal: '2024-06-01T14:30:00+02:00',
    localDateTime: '2024-06-01T14:30:00Z',
    timeZone: 'Europe/Paris',
    dateSource: null,
    timeZoneSource: null,
    dateConfidence: null,
    timeZoneConfidence: null,
  };
  const london = {
    dateTimeOriginal: '2024-06-01T13:30:00+01:00',
    localDateTime: '2024-06-01T13:30:00Z',
    timeZone: null,
  };
  const tokyo = { localDateTime: '2024-06-01T21:30:00.250', timeZone: 'Asia/Tokyo' };

  it.each([
    {
      title: 'the expected value',
      change: { result: paris, previous: london, verdict: Verdict.BothWrong, expected: tokyo },
      expected:
        'Expected: 2024-06-01 21:30:00.250 Asia/Tokyo. Actual: 2024-06-01 14:30:00 Europe/Paris. File: IMG_0001.jpg.',
    },
    {
      title: 'the previous result when that is correct',
      change: { result: paris, previous: london, verdict: Verdict.PreviousCorrect },
      expected: 'Expected: 2024-06-01 13:30:00. Actual: 2024-06-01 14:30:00 Europe/Paris. File: IMG_0001.jpg.',
    },
    {
      title: 'a correct new result',
      change: { result: paris, previous: london, verdict: Verdict.NewCorrect },
      expected: 'Actual: 2024-06-01 14:30:00 Europe/Paris, as expected. File: IMG_0001.jpg.',
    },
    {
      title: 'a missing result',
      change: { previous: london, verdict: Verdict.PreviousCorrect },
      expected: 'Expected: 2024-06-01 13:30:00. Actual: nothing. File: IMG_0001.jpg.',
    },
  ])('describes $title', ({ change, expected }) => {
    expect(sut.describe?.({ ...newData({}), ...change })).toBe(expected);
  });

  it('compares the result with the side the verdict names', () => {
    const data = { ...newData({}), result: paris, previous: london, verdict: Verdict.PreviousCorrect };

    expect(sut.summarize(data)).toEqual({
      comparison: [
        { label: 'Local time', actual: '2024-06-01 14:30:00', expected: '2024-06-01 13:30:00' },
        { label: 'Time zone', actual: 'Europe/Paris', expected: null },
      ],
      rows: [
        { label: 'Tool', value: '@immich/exif 0.1.0' },
        { label: 'File name', value: 'IMG_0001.jpg' },
        { label: 'File type', value: null },
        { label: 'Verdict', value: 'Previous result is correct' },
        { label: 'Previous', value: '2024-06-01 13:30:00' },
      ],
    });
  });

  it('compares the result with the expected value', () => {
    const data = { ...newData({}), verdict: Verdict.BothWrong, expected: tokyo };

    expect(sut.summarize(data)).toEqual({
      comparison: [
        { label: 'Local time', actual: null, expected: '2024-06-01 21:30:00.250' },
        { label: 'Time zone', actual: null, expected: 'Asia/Tokyo' },
      ],
      rows: [
        { label: 'File name', value: 'IMG_0001.jpg' },
        { label: 'File type', value: null },
        { label: 'Verdict', value: 'Both are wrong' },
        { label: 'Previous', value: null },
      ],
    });
  });
});
