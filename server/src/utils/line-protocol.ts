import { Constants } from '../constants.js';

export type Identity = { project: string; env: string; cluster: string; provider: string; region: string };

export type Sample = { measurement: string; field: string; tags: Record<string, string>; value: number };

export const toLine = ({ measurement, field, tags, value }: Sample, identity: Identity) => {
  const labels = Object.entries({ ...tags, ...identity })
    .filter(([, label]) => label !== '')
    .map(([key, label]) => `,${escapeName(key)}=${escapeValue(label)}`);
  return `${escapeMeasurement(measurement)}${labels.join('')} ${escapeName(field)}=${value}`;
};

const escapeValue = (value: string) =>
  escapeName(value.slice(0, Constants.Telemetry.MaxTagValueLength).replaceAll(/[\r\n]+/g, ' '));

const escapeName = (name: string) => name.replaceAll(/[\\,= ]/g, String.raw`\$&`);

const escapeMeasurement = (measurement: string) => measurement.replaceAll(/[\\, ]/g, String.raw`\$&`);
