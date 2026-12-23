import { describe, expect, it } from 'vitest';
import { feedbackSearchQuerySchema, feedbackUpdateRequestSchema } from './feedback.js';

const getErrorPaths = (error?: { issues: { path: PropertyKey[] }[] }) =>
  error?.issues.map(({ path }) => path.join('.'));

describe('feedbackUpdateRequestSchema', () => {
  it.each([
    {},
    { status: 'open' },
    { status: 'closed', closeReason: 'resolved' },
    { closeReason: 'not-planned' },
    { closeReason: 'duplicate' },
    { closeReason: 'spam' },
    { isRead: true },
    { isRead: false },
  ])('accepts %j', (body) => {
    expect(feedbackUpdateRequestSchema.parse(body)).toEqual(body);
  });

  it.each([
    { title: 'an unknown status', body: { status: 'handled' }, path: 'status' },
    { title: 'an unknown reason', body: { closeReason: 'other' }, path: 'closeReason' },
    { title: 'an empty reason', body: { closeReason: null }, path: 'closeReason' },
    { title: 'a read marker that is text', body: { isRead: 'true' }, path: 'isRead' },
  ])('rejects $title', ({ body, path }) => {
    expect(getErrorPaths(feedbackUpdateRequestSchema.safeParse(body).error)).toEqual([path]);
  });
});

describe('feedbackSearchQuerySchema', () => {
  it.each([{ status: 'open' }, { status: 'closed' }, { closeReason: 'spam' }])('accepts %j', (query) => {
    expect(feedbackSearchQuerySchema.parse(query)).toMatchObject(query);
  });

  it.each([
    { title: '10 words', text: 'the upload of my album stops at the third photo' },
    { title: '10 words joined by punctuation', text: 'a-a_a.a/a,a:a;a(a)a' },
    { title: 'only punctuation', text: '-'.repeat(200) },
  ])('accepts a search for $title', ({ text }) => {
    expect(feedbackSearchQuerySchema.parse({ query: text })).toMatchObject({ query: text });
  });

  it.each([
    { title: '11 words', text: 'the upload of my album stops at the third photo again' },
    { title: '11 letters joined by punctuation', text: 'a-a_a.a/a,a:a;a(a)a"a' },
    { title: '11 letters around NUL', text: Array.from({ length: 11 }, () => 'é').join('\0') },
    { title: '11 numbers', text: '1 2 3 4 5 6 7 8 9 10 11' },
  ])('rejects a search for $title', ({ text }) => {
    const { error } = feedbackSearchQuerySchema.safeParse({ query: text });

    expect(error?.issues).toMatchObject([{ path: ['query'], message: 'Expected at most 10 words' }]);
  });

  it.each([
    { query: { status: 'spam' }, path: 'status' },
    { query: { closeReason: 'closed' }, path: 'closeReason' },
  ])('rejects $query', ({ query, path }) => {
    expect(getErrorPaths(feedbackSearchQuerySchema.safeParse(query).error)).toEqual([path]);
  });
});
