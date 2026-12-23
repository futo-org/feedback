import { Constants } from '../constants.js';
import type { Sample } from './line-protocol.js';

const { MinExponent, MaxExponent, BucketsPerDecade, BoundDecimals } = Constants.Telemetry.Histogram;

const bucketCount = (MaxExponent - MinExponent) * BucketsPerDecade;

export const toBucket = (
  metric: Pick<Sample, 'measurement' | 'field'>,
  tags: Record<string, string>,
  durationMs: number,
): Sample => ({ ...metric, tags: { ...tags, vmrange: toVmrange(durationMs) }, value: 1 });

export const toVmrange = (value: number) => {
  const position = (Math.log10(value) - MinExponent) * BucketsPerDecade;
  if (position < 0) {
    return `0...${toBound(0)}`;
  }

  if (position >= bucketCount) {
    return `${toBound(bucketCount)}...+Inf`;
  }

  const index = Math.max(Math.ceil(position) - 1, 0);
  return `${toBound(index)}...${toBound(index + 1)}`;
};

const toBound = (index: number) => {
  const [mantissa, exponent] = (10 ** (MinExponent + index / BucketsPerDecade))
    .toExponential(BoundDecimals)
    .split('e', 2);
  return `${mantissa}e${exponent[0]}${exponent.slice(1).padStart(2, '0')}`;
};
