import { Constants } from '#lib/constants.js';

const { MaxLength, Ellipsis, TrailingPunctuation } = Constants.Admin.Excerpt;

export const toExcerpt = (description: string) => {
  const [firstLine] = description.trim().split(/\r?\n/, 1);
  const line = firstLine.replaceAll(/\s+/g, ' ').trim();
  const chars = [...line];
  if (chars.length <= MaxLength) {
    return line;
  }

  const head = chars.slice(0, MaxLength - Ellipsis.length);
  const lastSpace = head.lastIndexOf(' ');
  const kept = lastSpace === -1 ? head : head.slice(0, lastSpace);
  return `${kept.join('').replace(TrailingPunctuation, '')}${Ellipsis}`;
};
