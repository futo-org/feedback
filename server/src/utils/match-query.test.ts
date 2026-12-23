import { Category, CloseReason, FeedbackStatus } from '@futo-org/feedback-sdk';
import { describe, expect, it } from 'vitest';
import { toMatchQuery } from './match-query.js';

describe(toMatchQuery.name, () => {
  it('matches nothing in particular without a filter', () => {
    expect(toMatchQuery({})).toBeNull();
  });

  it.each([
    ['every word', 'upload fails', '"upload" "fails"'],
    ['words between any whitespace', ' upload \n\t fails ', '"upload" "fails"'],
    ['words around a NUL', 'upload\0fails', '"upload" "fails"'],
    ['a quote as text', 'say "hi"', '"say" """hi"""'],
    ['operators as text', 'title:a* OR b', '"title:a*" "OR" "b"'],
  ])('searches %s', (_, query, terms) => {
    expect(toMatchQuery({ query })).toBe(`{title description} : (${terms})`);
  });

  it.each([
    [{ project: 'immich' }, 'project : "696d6d696368"'],
    [{ kind: 'datetime' }, 'kind : "6461746574696d65"'],
    [{ category: Category.Bug }, 'category : "627567"'],
    [{ status: FeedbackStatus.Open }, 'status : "6f70656e"'],
    [{ closeReason: CloseReason.NotPlanned }, 'close_reason : "6e6f742d706c616e6e6564"'],
  ])('matches the column of %j as hex', (filter, match) => {
    expect(toMatchQuery(filter)).toBe(match);
  });

  it('requires the words and every column', () => {
    expect(toMatchQuery({ query: 'upload', project: 'immich', category: Category.Bug })).toBe(
      '{title description} : ("upload") AND project : "696d6d696368" AND category : "627567"',
    );
  });
});
