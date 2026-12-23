import { describe, expect, it } from 'vitest';
import { newGeocodingData } from '../test/stubs.js';
import { findKind } from './index.js';

const sut = findKind('immich', 'geocoding')!;

const hoboken = { country: 'United States', state: 'New Jersey', city: 'Hoboken' };
const nothing = { country: null, state: null, city: null };

const issuesOf = (schema: typeof sut.schema, data: unknown) =>
  (schema.safeParse(data).error?.issues ?? []).map(({ code, path }) => [code, path.join('.')]);

describe('immich/geocoding', () => {
  describe('schema', () => {
    it.each([
      ['a result from a tool', {}],
      ['a result a person typed', { tool: null }],
      ['a tool without a version or build', { tool: { name: 'immich', version: null, build: null } }],
      ['a tool that returned nothing', { actual: nothing }],
      ['one expected value', { expected: { ...nothing, city: 'New York' } }],
      ['the ends of both ranges', { input: { latitude: -90, longitude: 180 } }],
    ])('accepts %s', (_, overrides) => {
      expect(issuesOf(sut.schema, newGeocodingData(overrides))).toEqual([]);
    });

    it.each([
      ['another version', { version: 2 }, 'invalid_value', 'version'],
      ['a missing latitude', { input: { longitude: -74.006 } }, 'invalid_type', 'input.latitude'],
      ['a null longitude', { input: { latitude: 40.7128, longitude: null } }, 'invalid_type', 'input.longitude'],
      ['a latitude over 90', { input: { latitude: 90.1, longitude: 0 } }, 'too_big', 'input.latitude'],
      ['a longitude under -180', { input: { latitude: 0, longitude: -180.1 } }, 'too_small', 'input.longitude'],
      ['a blank city', { actual: { ...hoboken, city: ' ' } }, 'too_small', 'actual.city'],
      ['a city over 200 characters', { actual: { ...hoboken, city: 'x'.repeat(201) } }, 'too_big', 'actual.city'],
      ['a tool without a name', { tool: { name: '', version: null, build: null } }, 'too_small', 'tool.name'],
      ['an unknown field', { actual: { ...hoboken, suburb: 'Downtown' } }, 'unrecognized_keys', 'actual'],
      ['a missing expected', { expected: undefined }, 'invalid_type', 'expected'],
      ['nothing expected', { expected: nothing }, 'custom', 'expected'],
      ['nothing expected and nothing returned', { actual: nothing, expected: nothing }, 'custom', 'expected'],
      ['the result as expected', { expected: { ...hoboken, city: ' Hoboken ' } }, 'custom', 'expected'],
    ])('refuses %s', (_, overrides, code, path) => {
      expect(issuesOf(sut.schema, newGeocodingData(overrides))).toEqual([[code, path]]);
    });

    it('names an empty expected next to a bad input', () => {
      const data = newGeocodingData({ input: { latitude: 91, longitude: 0 }, expected: nothing });

      expect(issuesOf(sut.schema, data)).toEqual([
        ['too_big', 'input.latitude'],
        ['custom', 'expected'],
      ]);
    });
  });

  describe('draft schema', () => {
    it.each([
      ['no expected', { expected: undefined }],
      ['a null expected', { expected: null }],
      ['nothing expected', { expected: nothing }],
      ['the result as expected', { expected: hoboken }],
    ])('accepts %s', (_, overrides) => {
      expect(issuesOf(sut.form!.draftSchema, newGeocodingData(overrides))).toEqual([]);
    });

    it.each([
      ['a missing latitude', { input: { longitude: -74.006 } }, 'invalid_type', 'input.latitude'],
      ['an unknown field', { extra: true }, 'unrecognized_keys', ''],
    ])('refuses %s', (_, overrides, code, path) => {
      expect(issuesOf(sut.form!.draftSchema, newGeocodingData(overrides))).toEqual([[code, path]]);
    });
  });

  describe('describe', () => {
    it.each([
      [
        'both places',
        {},
        'Expected: New York, New York, United States. Actual: Hoboken, New Jersey, United States. Location: 40.7128, -74.006.',
      ],
      [
        'only the given parts',
        { actual: nothing, expected: { ...nothing, country: 'France' } },
        'Expected: France. Actual: nothing. Location: 40.7128, -74.006.',
      ],
    ])('names %s', (_, overrides, description) => {
      expect(sut.describe?.(newGeocodingData(overrides))).toBe(description);
    });
  });

  describe('summarize', () => {
    it('compares each field and lists the tool and the input', () => {
      expect(sut.summarize(newGeocodingData({ actual: { ...hoboken, city: null } }))).toEqual({
        comparison: [
          { label: 'Country', actual: 'United States', expected: 'United States' },
          { label: 'State or region', actual: 'New Jersey', expected: 'New York' },
          { label: 'City', actual: null, expected: 'New York' },
        ],
        rows: [
          { label: 'Tool', value: 'immich' },
          { label: 'Version', value: '2.4.0' },
          { label: 'Build', value: 'cities500-2026-11' },
          { label: 'Latitude', value: '40.7128' },
          { label: 'Longitude', value: '-74.006' },
        ],
      });
    });

    it('lists no tool for a result a person typed', () => {
      expect(sut.summarize(newGeocodingData({ tool: null }))?.rows).toEqual([
        { label: 'Latitude', value: '40.7128' },
        { label: 'Longitude', value: '-74.006' },
      ]);
    });

    it('summarizes nothing when the data does not parse', () => {
      expect(sut.summarize(newGeocodingData({ version: 2 }))).toBeNull();
    });
  });

  it('has no location to remove', () => {
    expect(sut.hasLocation(newGeocodingData())).toBe(false);
  });
});
