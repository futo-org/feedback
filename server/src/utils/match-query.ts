import type { FeedbackFilter } from '../dtos/feedback.dto.js';
import { toHex } from './hex.js';

export const toMatchQuery = ({ query, project, kind, category, status, closeReason }: FeedbackFilter) => {
  const words = query === undefined ? [] : [`{title description} : (${toTerms(query)})`];
  const values = Object.entries({ project, kind, category, status, close_reason: closeReason })
    .filter((entry): entry is [string, string] => entry[1] !== undefined)
    .map(([column, value]) => `${column} : "${toHex(new TextEncoder().encode(value))}"`);
  const parts = [...words, ...values];
  return parts.length === 0 ? null : parts.join(' AND ');
};

const toTerms = (text: string) =>
  text
    .replaceAll('\0', ' ')
    .trim()
    .split(/\s+/)
    .map((term) => `"${term.replaceAll('"', '""')}"`)
    .join(' ');
