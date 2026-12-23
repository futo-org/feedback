import { describe, expect, it } from 'vitest';
import { toDataText } from './data-text.js';

const words = (length: number) => 'lorem ipsum '.repeat(length / 12);

const nest = (value: unknown, depth: number): unknown => (depth === 0 ? value : [nest(value, depth - 1)]);

describe(toDataText.name, () => {
  it('highlights ordinary exiftool output', () => {
    const tags = Object.fromEntries(
      Array.from({ length: 300 }, (_, index) => [`MakerNotes:Tag${index}`, `${index} ${words(60)}`]),
    );

    expect(toDataText({ tags })).toEqual({ text: JSON.stringify({ tags }, null, 2), isHighlighted: true });
  });

  it.each([
    { title: 'a long run of letters', data: { tag: 'a'.repeat(501) } },
    { title: 'a long run of letters and digits', data: { tag: 'a1_$'.repeat(126) } },
    { title: 'a long text', data: { tag: words(60_000) } },
  ])('shows $title plain and indented', ({ data }) => {
    expect(toDataText(data)).toEqual({ text: JSON.stringify(data, null, 2), isHighlighted: false });
  });

  it('highlights a run of letters at the limit', () => {
    expect(toDataText({ tag: 'a'.repeat(500) }).isHighlighted).toBe(true);
  });

  it('shows nested data that would grow too long on one line', () => {
    const data = nest(
      Array.from({ length: 10_000 }, () => 0),
      27,
    );

    expect(toDataText(data)).toEqual({ text: JSON.stringify(data), isHighlighted: false });
  });
});
