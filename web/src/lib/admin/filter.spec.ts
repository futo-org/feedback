import { Category, CloseReason, FeedbackStatus } from '@futo-org/feedback-sdk';
import { describe, expect, it } from 'vitest';
import {
  countActiveFilters,
  defaultFeedbackFilter,
  getQueryError,
  readFeedbackPage,
  toFeedbackHref,
  toFeedbackSearchQuery,
  toPagerLinks,
  withStatus,
  type FeedbackFilter,
} from './filter.js';

const projectIds = ['immich', 'futo-notes'];

const read = (search: string) => readFeedbackPage(new URLSearchParams(search), projectIds);

const filterOf = (overrides: Partial<FeedbackFilter>): FeedbackFilter => ({ ...defaultFeedbackFilter, ...overrides });

describe('readFeedbackPage', () => {
  it('starts on the first page of open reports', () => {
    expect(read('')).toEqual({
      filter: {
        status: FeedbackStatus.Open,
        closeReason: null,
        project: null,
        category: null,
        clientIp: null,
        query: null,
      },
      projectId: null,
      cursors: [],
    });
  });

  it('takes the project of the page over the one in the search', () => {
    const page = readFeedbackPage(new URLSearchParams('project=futo-notes&query=sync'), projectIds, 'immich');

    expect(page).toEqual({ projectId: 'immich', filter: filterOf({ project: 'immich', query: 'sync' }), cursors: [] });
  });

  it('reads every filter', () => {
    const search = 'status=closed&closeReason=not-planned&project=immich&category=bug&clientIp=192.0.2.7&query=upload';

    expect(read(search).filter).toEqual({
      status: FeedbackStatus.Closed,
      closeReason: CloseReason.NotPlanned,
      project: 'immich',
      category: Category.Bug,
      clientIp: '192.0.2.7',
      query: 'upload',
    });
  });

  it('reads any status', () => {
    expect(read('status=any').filter.status).toBeNull();
  });

  it.each([
    { search: 'status=closed&closeReason=spam', expected: CloseReason.Spam },
    { search: 'status=any&closeReason=spam', expected: CloseReason.Spam },
    { search: 'status=open&closeReason=spam', expected: null },
    { search: 'closeReason=spam', expected: null },
    { search: 'status=closed&closeReason=other', expected: null },
  ])('reads the reason $expected from $search', ({ search, expected }) => {
    expect(read(search).filter.closeReason).toBe(expected);
  });

  it.each([
    { title: 'status', search: 'status=handled' },
    { title: 'project', search: 'project=photos' },
    { title: 'category', search: 'category=praise' },
    { title: 'address', search: 'clientIp=192.0.2' },
    { title: 'address range', search: 'clientIp=192.0.2.0/24' },
    { title: 'blank search', search: 'query=%20%20' },
    { title: 'search over the limit', search: `query=${'a'.repeat(201)}` },
    { title: 'search with too many words', search: `query=${'a-'.repeat(11)}` },
  ])('ignores an unknown $title', ({ search }) => {
    expect(read(search).filter).toEqual(defaultFeedbackFilter);
  });

  it('trims the search', () => {
    expect(read('query=%20upload%20').filter.query).toBe('upload');
  });

  it('reads the cursor trail in order', () => {
    expect(read('cursor=a&cursor=b').cursors).toEqual(['a', 'b']);
  });

  it('drops empty cursors', () => {
    expect(read('cursor=&cursor=b').cursors).toEqual(['b']);
  });
});

describe('getQueryError', () => {
  it('names the limit of words', () => {
    expect(getQueryError('a-'.repeat(11))).toBe('Expected at most 10 words');
  });

  it.each(['', '  ', 'upload stalls'])('accepts %j', (text) => {
    expect(getQueryError(text)).toBeUndefined();
  });
});

describe('toFeedbackHref', () => {
  it('keeps defaults out of the URL', () => {
    expect(toFeedbackHref(defaultFeedbackFilter)).toBe('/admin/feedback');
  });

  it('writes every filter', () => {
    const filter = filterOf({
      status: null,
      closeReason: CloseReason.Duplicate,
      project: 'immich',
      category: Category.Feature,
      clientIp: '2001:db8::7',
      query: 'dark mode',
    });

    expect(toFeedbackHref(filter)).toBe(
      '/admin/feedback?status=any&closeReason=duplicate&project=immich&category=feature&clientIp=2001%3Adb8%3A%3A7&query=dark+mode',
    );
  });

  it('writes the cursor trail', () => {
    expect(toFeedbackHref(defaultFeedbackFilter, { cursors: ['a', 'b'] })).toBe('/admin/feedback?cursor=a&cursor=b');
  });

  it('leaves the project out of the search on the page of a project', () => {
    const filter = filterOf({ status: null, project: 'immich', query: 'upload' });

    expect(toFeedbackHref(filter, { projectId: 'immich', cursors: ['a'] })).toBe(
      '/admin/projects/immich?status=any&query=upload&cursor=a',
    );
  });

  it.each([
    filterOf({}),
    filterOf({ status: null, clientIp: '2001:db8::7' }),
    filterOf({ status: FeedbackStatus.Closed, closeReason: CloseReason.Spam, project: 'futo-notes', query: 'sync' }),
  ])('reads back what it writes for %o', (filter) => {
    const url = new URL(toFeedbackHref(filter, { cursors: ['a'] }), 'https://feedback.futo.tech');

    expect(readFeedbackPage(url.searchParams, projectIds)).toEqual({ projectId: null, filter, cursors: ['a'] });
  });
});

describe('withStatus', () => {
  it.each([
    { status: FeedbackStatus.Closed, closeReason: CloseReason.Spam },
    { status: null, closeReason: CloseReason.Spam },
    { status: FeedbackStatus.Open, closeReason: null },
  ])('has the reason $closeReason after choosing $status', ({ status, closeReason }) => {
    const filter = filterOf({ status: FeedbackStatus.Closed, closeReason: CloseReason.Spam, project: 'immich' });

    expect(withStatus(filter, status)).toEqual(filterOf({ status, closeReason, project: 'immich' }));
  });
});

describe('countActiveFilters', () => {
  it.each([
    { filter: filterOf({}), expected: 0 },
    { filter: filterOf({ status: null, query: 'upload', clientIp: '192.0.2.7' }), expected: 0 },
    { filter: filterOf({ category: Category.Bug }), expected: 1 },
    { filter: filterOf({ status: null, closeReason: CloseReason.Spam, project: 'immich' }), expected: 2 },
  ])('is $expected for $filter', ({ filter, expected }) => {
    expect(countActiveFilters(filter, { showProject: true })).toBe(expected);
  });

  it('leaves out the project when it is not a choice', () => {
    const filter = filterOf({ project: 'immich', category: Category.Bug });

    expect(countActiveFilters(filter, { showProject: false })).toBe(1);
  });
});

describe('toFeedbackSearchQuery', () => {
  it('asks for open reports from the start', () => {
    expect(toFeedbackSearchQuery({ projectId: null, filter: defaultFeedbackFilter, cursors: [] })).toEqual({
      status: FeedbackStatus.Open,
    });
  });

  it('asks for any status after the last cursor', () => {
    const filter = filterOf({ status: null, project: 'immich', query: 'upload' });
    const page = { projectId: null, filter, cursors: ['a', 'b'] };

    expect(toFeedbackSearchQuery(page)).toEqual({ project: 'immich', query: 'upload', cursor: 'b' });
  });
});

describe('toPagerLinks', () => {
  const filter = filterOf({ category: Category.Bug });

  it('has neither link on a single page', () => {
    expect(toPagerLinks({ projectId: null, filter, cursors: [] }, { hasMore: false, nextCursor: null })).toEqual({
      page: 1,
      previousHref: null,
      nextHref: null,
    });
  });

  it('adds the next cursor to the trail', () => {
    expect(toPagerLinks({ projectId: null, filter, cursors: ['a'] }, { hasMore: true, nextCursor: 'b' })).toEqual({
      page: 2,
      previousHref: '/admin/feedback?category=bug',
      nextHref: '/admin/feedback?category=bug&cursor=a&cursor=b',
    });
  });

  it('goes back one page at a time', () => {
    const links = toPagerLinks({ projectId: null, filter, cursors: ['a', 'b'] }, { hasMore: false, nextCursor: 'b' });

    expect(links).toEqual({ page: 3, previousHref: '/admin/feedback?category=bug&cursor=a', nextHref: null });
  });

  it('stays on the page of a project', () => {
    const page = { projectId: 'immich', filter: filterOf({ project: 'immich' }), cursors: ['a'] };

    expect(toPagerLinks(page, { hasMore: true, nextCursor: 'b' })).toEqual({
      page: 2,
      previousHref: '/admin/projects/immich',
      nextHref: '/admin/projects/immich?cursor=a&cursor=b',
    });
  });
});
