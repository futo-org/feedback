import { HandoffStatus } from '#lib/enums.js';
import { newDateTimeData, projects } from '#test/fixtures.js';
import { Category, encodeHandoff, findKind, Platform, type HandoffPayloadDto } from '@futo-org/feedback-sdk';
import { newGeocodingData } from '@futo-org/feedback-sdk/test/stubs';
import { describe, expect, it } from 'vitest';
import { readHandoff } from './handoff.js';

const newPayload = (): HandoffPayloadDto => ({
  version: 1,
  project: 'immich',
  kind: 'datetime',
  category: Category.Bug,
  title: 'Wrong date for IMG_0001.jpg',
  description: 'The date is off by one day.',
  appVersion: '2.4.0',
  platform: Platform.Web,
  data: newDateTimeData({ GPSLatitude: 48.8584 }),
});

const hashOf = async (payload: HandoffPayloadDto) => `#${await encodeHandoff(payload)}`;

describe(readHandoff.name, () => {
  it('reads nothing without a fragment', async () => {
    expect(await readHandoff('', projects)).toEqual({ status: HandoffStatus.None });
  });

  it('reads a report with attached data', async () => {
    const read = await readHandoff(await hashOf(newPayload()), projects);

    expect(read).toEqual({
      status: HandoffStatus.Valid,
      prefill: {
        project: 'immich',
        category: 'bug',
        title: 'Wrong date for IMG_0001.jpg',
        description: 'The date is off by one day.',
        appVersion: '2.4.0',
        platform: 'web',
        attachment: {
          kind: 'datetime',
          name: 'Date and time',
          data: newDateTimeData({ GPSLatitude: 48.8584 }),
          definition: findKind('immich', 'datetime'),
        },
        correction: null,
      },
    });
  });

  it('reads a report without attached data', async () => {
    const read = await readHandoff(await hashOf({ version: 1, project: 'futo-notes', title: 'Sync stops' }), projects);

    expect(read).toEqual({
      status: HandoffStatus.Valid,
      prefill: {
        project: 'futo-notes',
        category: null,
        title: 'Sync stops',
        description: null,
        appVersion: null,
        platform: null,
        attachment: null,
        correction: null,
      },
    });
  });

  it.each([
    { title: 'with an expected value', data: newGeocodingData(), expected: newGeocodingData() },
    {
      title: 'without an expected value',
      data: newGeocodingData({ expected: undefined }),
      expected: newGeocodingData({ expected: null }),
    },
  ])('reads a correction $title into the form', async ({ data, expected }) => {
    const read = await readHandoff(await hashOf({ version: 1, project: 'immich', kind: 'geocoding', data }), projects);

    expect(read).toMatchObject({
      status: HandoffStatus.Valid,
      prefill: { category: 'correction', attachment: null, correction: { kind: 'geocoding', data: expected } },
    });
  });

  it('keeps the category of a correction link', async () => {
    const payload = { ...newPayload(), kind: 'geocoding', data: newGeocodingData() };

    expect(await readHandoff(await hashOf(payload), projects)).toMatchObject({ prefill: { category: 'bug' } });
  });

  it.each([
    { title: 'a damaged link', hash: async () => '#input=abc+def' },
    { title: 'an unknown project', hash: () => hashOf({ ...newPayload(), project: 'unknown' }) },
    { title: 'a kind the project does not list', hash: () => hashOf({ ...newPayload(), project: 'futo-notes' }) },
    { title: 'an unknown kind', hash: () => hashOf({ ...newPayload(), kind: 'unknown' }) },
    { title: 'a kind without data', hash: () => hashOf({ ...newPayload(), data: null }) },
    {
      title: 'a correction without its input',
      hash: () => hashOf({ ...newPayload(), kind: 'geocoding', data: newGeocodingData({ input: {} }) }),
    },
    { title: 'data that fails the kind schema', hash: () => hashOf({ ...newPayload(), data: { version: 2 } }) },
  ])('rejects $title', async ({ hash }) => {
    expect(await readHandoff(await hash(), projects)).toEqual({ status: HandoffStatus.Invalid });
  });
});
