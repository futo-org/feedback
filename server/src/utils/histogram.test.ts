import { describe, expect, it } from 'vitest';
import { toVmrange } from './histogram.js';

describe('toVmrange', () => {
  it.each([
    [0, '0...1.000e-09'],
    [1e-10, '0...1.000e-09'],
    [1e-9, '1.000e-09...1.136e-09'],
    [0.001, '8.799e-04...1.000e-03'],
    [0.5, '4.642e-01...5.275e-01'],
    [1, '8.799e-01...1.000e+00'],
    [1.2, '1.136e+00...1.292e+00'],
    [3, '2.783e+00...3.162e+00'],
    [10, '8.799e+00...1.000e+01'],
    [12.5, '1.136e+01...1.292e+01'],
    [30, '2.783e+01...3.162e+01'],
    [100, '8.799e+01...1.000e+02'],
    [250, '2.448e+02...2.783e+02'],
    [1000, '8.799e+02...1.000e+03'],
    [2e18, '1.000e+18...+Inf'],
  ])('puts %s in the bucket VictoriaMetrics uses', (value, vmrange) => {
    expect(toVmrange(value)).toBe(vmrange);
  });
});
