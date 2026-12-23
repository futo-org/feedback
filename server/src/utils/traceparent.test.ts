import { describe, expect, it } from 'vitest';
import { parseTraceparent } from './traceparent.js';

describe(parseTraceparent.name, () => {
  it.each(['00', '01'])('reads both ids with the flags %s', (flags) => {
    expect(parseTraceparent(`00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-${flags}`)).toEqual({
      traceId: '0af7651916cd43dd8448eb211c80319c',
      parentSpanId: 'b7ad6b7169203331',
    });
  });

  it.each([
    ['no header', null],
    ['an empty header', ''],
    ['another version', '01-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01'],
    ['an all-zero trace id', '00-00000000000000000000000000000000-b7ad6b7169203331-01'],
    ['an all-zero parent id', '00-0af7651916cd43dd8448eb211c80319c-0000000000000000-01'],
    ['upper case', '00-0AF7651916CD43DD8448EB211C80319C-B7AD6B7169203331-01'],
    ['a short trace id', '00-0af7651916cd43dd-b7ad6b7169203331-01'],
    ['no flags', '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331'],
    ['extra parts', '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01-x'],
  ])('ignores %s', (_, header) => {
    expect(parseTraceparent(header)).toBeNull();
  });
});
