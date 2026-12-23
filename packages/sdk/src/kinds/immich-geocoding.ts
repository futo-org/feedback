import { Constants } from '../constants.js';
import { FieldType } from '../enum.js';
import { defineCorrection, type FieldValues } from './correction.js';

const { Correction, ImmichGeocoding } = Constants;

const place = { type: FieldType.Text, isRequired: false, maxLength: ImmichGeocoding.PlaceMaxLength } as const;

export const immichGeocoding = defineCorrection({
  inputLabel: 'Location',
  input: [
    {
      id: 'latitude',
      label: 'Latitude',
      type: FieldType.Number,
      isRequired: true,
      min: -ImmichGeocoding.LatitudeMax,
      max: ImmichGeocoding.LatitudeMax,
    },
    {
      id: 'longitude',
      label: 'Longitude',
      type: FieldType.Number,
      isRequired: true,
      min: -ImmichGeocoding.LongitudeMax,
      max: ImmichGeocoding.LongitudeMax,
    },
  ],
  result: [
    { id: 'country', label: 'Country', ...place },
    { id: 'state', label: 'State or region', ...place },
    { id: 'city', label: 'City', ...place },
  ],
  describe: ({ input, actual, expected }) =>
    `Expected: ${toPlace(expected)}. Actual: ${toPlace(actual)}. Location: ${input.latitude}, ${input.longitude}.`,
});

const toPlace = ({ city, state, country }: FieldValues) =>
  [city, state, country].filter((name) => name !== null).join(', ') || Correction.Nothing;
