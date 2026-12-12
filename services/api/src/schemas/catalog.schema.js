import { z } from 'zod';
import { ApiError } from '../utils/api-error.js';
import { assertKnownQueryKeys, parseBooleanQuery, parsePagination, parseSort } from '../utils/query.js';

const MOVIE_RELEASE_STATUSES = new Set(['now_showing', 'coming_soon']);
const MOVIE_SORT_ALLOW_LIST = {
  title: 'movies.title',
};
const AGE_CLASSIFICATIONS = ['P', 'K', 'T13', 'T16', 'T18', 'C'];

export const createCinemaSchema = z
  .object({
    name: z.string().trim().min(2).max(150),
    address: z.string().trim().min(2).max(255),
    city: z.string().trim().min(2).max(100),
    isActive: z.boolean().optional().default(true),
  })
  .strict();

export const updateCinemaSchema = z
  .object({
    name: z.string().trim().min(2).max(150).optional(),
    address: z.string().trim().min(2).max(255).optional(),
    city: z.string().trim().min(2).max(100).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((val) => Object.keys(val).length > 0, {
    message: 'At least one cinema field must be provided',
  });

const trailerUrlSchema = z
  .string()
  .trim()
  .url()
  .max(500)
  .refine((val) => val.startsWith('http://') || val.startsWith('https://'), {
    message: 'trailerUrl must be an http or https URL',
  });

export const createMovieSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    synopsis: z.string().trim().max(2000).optional().default(''),
    durationMinutes: z.number().int().min(1).max(600),
    posterUrl: z.union([z.string().trim().min(1).max(500), z.null()]).optional().default(null),
    ageClassification: z.union([z.enum(AGE_CLASSIFICATIONS), z.null()]).optional().default(null),
    trailerUrl: z.union([trailerUrlSchema, z.null()]).optional().default(null),
    status: z.enum(['active', 'inactive']).optional().default('active'),
    genreIds: z.array(z.uuid()).max(20).optional().default([]),
  })
  .strict();

export const updateMovieSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    synopsis: z.string().trim().max(2000).optional(),
    durationMinutes: z.number().int().min(1).max(600).optional(),
    posterUrl: z.union([z.string().trim().min(1).max(500), z.null()]).optional(),
    ageClassification: z.union([z.enum(AGE_CLASSIFICATIONS), z.null()]).optional(),
    trailerUrl: z.union([trailerUrlSchema, z.null()]).optional(),
    status: z.enum(['active', 'inactive']).optional(),
    genreIds: z.array(z.uuid()).max(20).optional(),
  })
  .strict()
  .refine((val) => Object.keys(val).length > 0, {
    message: 'At least one movie field must be provided',
  });

export const createGenreSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
  })
  .strict();

export const updateGenreSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
  })
  .strict();

export function parseListGenresQuery(query = {}) {
  assertKnownQueryKeys(query, ['page', 'pageSize']);
  return parsePagination(query);
}

export function parseListCinemasQuery(query = {}) {
  assertKnownQueryKeys(query, ['includeInactive', 'page', 'pageSize']);
  return {
    ...parsePagination(query),
    includeInactive: parseBooleanQuery(query.includeInactive, 'includeInactive'),
  };
}

export function parseListMoviesQuery(query = {}) {
  assertKnownQueryKeys(query, ['q', 'releaseStatus', 'includeInactive', 'sort', 'page', 'pageSize']);
  const pagination = parsePagination(query);
  const includeInactive = parseBooleanQuery(query.includeInactive, 'includeInactive');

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
    includeInactive,
    sort,
  };
}
