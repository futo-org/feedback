import { describe, expect, it } from 'vitest';
import { toExcerpt } from './excerpt.js';

describe(toExcerpt.name, () => {
  it.each([
    ['keeps a short line', 'The upload stops.', 'The upload stops.'],
    ['takes the first line', 'The upload stops.\nIt happens on every file.', 'The upload stops.'],
    ['takes the first line before a CRLF', 'The upload stops.\r\nEvery time.', 'The upload stops.'],
    ['skips leading blank lines', '\n  \t\r\n\nThe upload stops.\nEvery time.', 'The upload stops.'],
    ['collapses tabs and repeated spaces', '\tThe  upload \t stops.  \nEvery time.', 'The upload stops.'],
    ['keeps a line of 80 characters', 'x'.repeat(80), 'x'.repeat(80)],
    ['keeps a line of 80 emoji', '📷'.repeat(80), '📷'.repeat(80)],
    [
      'cuts a long line at a word boundary',
      'The upload button does nothing when I tap it twice after the app was in the background for a while',
      'The upload button does nothing when I tap it twice after the app was in the…',
    ],
    ['drops a comma before the cut', `Wrong city, ${'x'.repeat(80)}`, 'Wrong city…'],
    ['cuts a long line without spaces', 'x'.repeat(81), `${'x'.repeat(79)}…`],
    ['cuts between emoji', '📷'.repeat(81), `${'📷'.repeat(79)}…`],
  ])('%s', (_, description, excerpt) => {
    expect(toExcerpt(description)).toBe(excerpt);
  });
});
