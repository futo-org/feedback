import { Constants } from '#lib/constants.js';
import {
  Category,
  CloseReason,
  FeedbackStatus,
  feedbackDeleteQuerySchema,
  feedbackSearchQuerySchema,
  type FeedbackSearchQueryDto,
  type FeedbackSearchResponseDto,
} from '@futo-org/feedback-sdk';

type FilterField = 'status' | 'closeReason' | 'project' | 'category' | 'clientIp' | 'query';

export type FeedbackFilter = { [Field in FilterField]: NonNullable<FeedbackSearchQueryDto[Field]> | null };

export type FeedbackPage = { projectId: string | null; filter: FeedbackFilter; cursors: string[] };

type PageOptions = Partial<Omit<FeedbackPage, 'filter'>>;

export const defaultFeedbackFilter: FeedbackFilter = {
  status: FeedbackStatus.Open,
  closeReason: null,
  project: null,
  category: null,
  clientIp: null,
  query: null,
};

export const toAddressFilter = (clientIp: string): FeedbackFilter => ({
  ...defaultFeedbackFilter,
  status: null,
  clientIp,
});

export const hasReasonFilter = (status: FeedbackFilter['status']) => status !== FeedbackStatus.Open;

export const withStatus = (filter: FeedbackFilter, status: FeedbackFilter['status']): FeedbackFilter => ({
  ...filter,
  status,
  closeReason: hasReasonFilter(status) ? filter.closeReason : null,
});

export const countActiveFilters = (
  { project, category, closeReason }: FeedbackFilter,
  { showProject }: { showProject: boolean },
) => [showProject ? project : null, category, closeReason].filter((value) => value !== null).length;

export const getQueryError = (text: string) => parseQuery(text).error?.issues[0].message;

const { AnyOption, CursorParam, FeedbackPath, ProjectsPath } = Constants.Admin;

export const readFeedbackPage = (
  params: URLSearchParams,
  projectIds: string[],
  projectId: string | null = null,
): FeedbackPage => ({
  projectId,
  filter: withStatus(
    {
      ...defaultFeedbackFilter,
      closeReason: oneOf(Object.values(CloseReason), params.get('closeReason')),
      project: projectId ?? oneOf(projectIds, params.get('project')),
      category: oneOf(Object.values(Category), params.get('category')),
      clientIp: readClientIp(params.get('clientIp')),
      query: readQuery(params.get('query')),
    },
    readStatus(params.get('status')),
  ),
  cursors: params.getAll(CursorParam).filter((cursor) => cursor.length > 0),
});

export const toFeedbackSearchQuery = ({ filter, cursors }: FeedbackPage): FeedbackSearchQueryDto => {
  const entries = Object.entries({ ...filter, cursor: cursors.at(-1) ?? null });
  return Object.fromEntries(entries.filter(([, value]) => value !== null));
};

export const toPagerLinks = (
  { projectId, filter, cursors }: FeedbackPage,
  { hasMore, nextCursor }: Pick<FeedbackSearchResponseDto, 'hasMore' | 'nextCursor'>,
) => ({
  page: cursors.length + 1,
  previousHref: cursors.length > 0 ? toFeedbackHref(filter, { projectId, cursors: cursors.slice(0, -1) }) : null,
  nextHref:
    hasMore && nextCursor !== null ? toFeedbackHref(filter, { projectId, cursors: [...cursors, nextCursor] }) : null,
});

export const toFeedbackHref = (filter: FeedbackFilter, options: PageOptions = {}) => {
  const path = options.projectId ? `${ProjectsPath}/${options.projectId}` : FeedbackPath;
  return `${path}${toFeedbackSearch(filter, options)}`;
};

export const toFeedbackSearch = (
  { status, ...filter }: FeedbackFilter,
  { projectId = null, cursors = [] }: PageOptions = {},
) => {
  const params = new URLSearchParams();
  if (status !== defaultFeedbackFilter.status) {
    params.set('status', status ?? AnyOption);
  }

  for (const [key, value] of Object.entries({ ...filter, ...(projectId !== null && { project: null }) })) {
    if (value !== null) {
      params.set(key, value);
    }
  }

  for (const cursor of cursors) {
    params.append(CursorParam, cursor);
  }

  const search = params.toString();
  return search ? `?${search}` : '';
};

const readStatus = (value: string | null) =>
  value === AnyOption ? null : (oneOf(Object.values(FeedbackStatus), value) ?? defaultFeedbackFilter.status);

const readClientIp = (clientIp: string | null) =>
  feedbackDeleteQuerySchema.safeParse({ clientIp }).data?.clientIp ?? null;

const readQuery = (value: string | null) => parseQuery(value ?? '').data ?? null;

const parseQuery = (text: string) => feedbackSearchQuerySchema.shape.query.safeParse(text.trim() || undefined);

const oneOf = <T extends string>(values: readonly T[], value: string | null) =>
  values.find((item) => item === value) ?? null;
