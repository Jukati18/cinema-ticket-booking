import { ApiError } from '../utils/api-error.js';
import { assertKnownQueryKeys, parsePagination, parseSort } from '../utils/query.js';

const MOVIE_RELEASE_STATUSES = new Set(['now_showing', 'coming_soon']);
const MOVIE_SORT_ALLOW_LIST = {
  title: 'movies.title',
};

export function parseListCinemasQuery(query = {}) {
  assertKnownQueryKeys(query, ['page', 'pageSize']);
  return parsePagination(query);
}

export function parseListMoviesQuery(query = {}) {
  assertKnownQueryKeys(query, ['q', 'releaseStatus', 'sort', 'page', 'pageSize']);
  const pagination = parsePagination(query);

  let q;
  if (query.q !== undefined) {
    const rawQ = String(query.q).trim();
    if (rawQ.length < 2 || rawQ.length > 100) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Search query must be between 2 and 100 characters', [
        {
          field: 'q',
          code: 'invalid_length',
          message: 'q must be between 2 and 100 characters',
        },
      ]);
    }
    q = rawQ;
  }

  let releaseStatus;
  if (query.releaseStatus !== undefined) {
    const rawStatus = String(query.releaseStatus);
    if (!MOVIE_RELEASE_STATUSES.has(rawStatus)) {
      throw new ApiError(400, 'INVALID_QUERY', 'Invalid releaseStatus filter', [
        {
          field: 'releaseStatus',
          code: 'invalid_enum',
          message: 'releaseStatus must be one of: now_showing, coming_soon',
        },
      ]);
    }
    releaseStatus = rawStatus;
  }

  const sort = parseSort(query.sort, MOVIE_SORT_ALLOW_LIST, 'title');

  return {
    ...pagination,
    q,
    releaseStatus,
    sort,
  };
}
