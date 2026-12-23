import { describe, expect, it } from 'vitest';
import { Verdict } from '../enum.js';
import { withoutLocationTags, type ImmichDateTimeData } from './immich-datetime.js';

const location = {
  GPSLatitude: 48.8584,
  GPSLatitudeRef: 'N',
  GPSLongitude: 2.2945,
  GPSLongitudeRef: 'E',
  GPSPosition: '48.8584 2.2945',
  GeolocationPosition: '48.86, 2.29',
  GeolocationDistance: '1.2 km',
  GeolocationTimeZone: 'Europe/Paris',
};

const newData = (sidecarTags: ImmichDateTimeData['evidence']['sidecarTags']): ImmichDateTimeData => ({
  version: 1,
  fileName: 'IMG_0001.jpg',
  fileType: null,
  evidence: {
    tags: { DateTimeOriginal: '2024:06:01 14:30:00', ...location },
    sidecarTags,
    file: { createdAt: '2024-06-01T12:30:00Z', modifiedAt: '2024-06-01T12:30:00Z', birthtime: null },
  },
  result: null,
  previous: null,
  verdict: Verdict.NewCorrect,
  expected: null,
});

describe(withoutLocationTags.name, () => {
  it('removes location tags from tags and sidecar tags', () => {
    const data = newData({ OffsetTimeOriginal: '+02:00', ...location });

    const stripped = withoutLocationTags(data);

    expect(stripped.evidence.tags).toEqual({ DateTimeOriginal: '2024:06:01 14:30:00' });
    expect(stripped.evidence.sidecarTags).toEqual({ OffsetTimeOriginal: '+02:00' });
  });

  it.each([
    'GPSCoordinates',
    'GPSDestLatitude',
    'GPSAltitude',
    'gpslatitude',
    'Composite:GPSPosition',
    'XMP:XMP-drone-dji:GpsLongtitude',
    'GeolocationCity',
    'LocationInformation',
    'LocationName',
    'LocationShownCity',
    'Latitude',
    'City',
    'IPTC:Sub-location',
    'Province-State',
    'Country',
    'Country-PrimaryLocationName',
    'MakerNotes:Panasonic:Landmark',
    'CellTowerID',
  ])('removes %s', (name) => {
    const stripped = withoutLocationTags(newData({ Make: 'Canon', [name]: 'Hoboken' }));

    expect(stripped.evidence.sidecarTags).toEqual({ Make: 'Canon' });
  });

  it.each(['GPSDateStamp', 'GPSTimeStamp', 'Composite:GPSDateTime', 'LocationDate', 'TimeZoneCity', 'SubjectLocation'])(
    'keeps %s',
    (name) => {
      const stripped = withoutLocationTags(newData({ [name]: '2024:06:01' }));

      expect(stripped.evidence.sidecarTags).toEqual({ [name]: '2024:06:01' });
    },
  );

  it('keeps missing sidecar tags as null', () => {
    const stripped = withoutLocationTags(newData(null));

    expect(stripped.evidence.sidecarTags).toBeNull();
  });

  it('leaves everything outside the tags unchanged', () => {
    const data = newData(null);

    const stripped = withoutLocationTags(data);

    expect({ ...stripped, evidence: { ...stripped.evidence, tags: data.evidence.tags } }).toEqual(data);
  });

  it('does not change the data it is given', () => {
    const data = newData({ ...location });

    withoutLocationTags(data);

    expect(data.evidence.tags).toMatchObject(location);
    expect(data.evidence.sidecarTags).toEqual(location);
  });
});
