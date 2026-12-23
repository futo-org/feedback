import { describe, expect, it } from 'vitest';
import { toOptions } from './options.js';

enum Size {
  Small = 'small',
  Large = 'large',
}

describe('toOptions', () => {
  it('labels each enum value in declaration order', () => {
    expect(toOptions(Size, { [Size.Large]: 'Large size', [Size.Small]: 'Small size' })).toEqual([
      { value: 'small', label: 'Small size' },
      { value: 'large', label: 'Large size' },
    ]);
  });
});
