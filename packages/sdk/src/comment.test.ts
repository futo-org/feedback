import { describe, expect, it } from 'vitest';
import { commentCreateRequestSchema } from './comment.js';

describe('commentCreateRequestSchema', () => {
  it.each([
    ['one character', 'a', 'a'],
    ['4000 characters', 'a'.repeat(4000), 'a'.repeat(4000)],
    ['4000 characters after trimming', ` ${'a'.repeat(4000)}\n`, 'a'.repeat(4000)],
    ['line breaks inside the text', '\nfirst\n\nsecond\n', 'first\n\nsecond'],
  ])('accepts %s', (_, body, expected) => {
    expect(commentCreateRequestSchema.parse({ body })).toEqual({ body: expected });
  });

  it.each([
    ['no body', {}],
    ['an empty body', { body: '' }],
    ['only whitespace', { body: ' \n\t ' }],
    ['4001 characters', { body: 'a'.repeat(4001) }],
    ['a body that is not text', { body: 1 }],
    ['an unknown field', { body: 'a', author: 'Avery Admin' }],
  ])('rejects %s', (_, dto) => {
    expect(commentCreateRequestSchema.safeParse(dto).success).toBe(false);
  });
});
