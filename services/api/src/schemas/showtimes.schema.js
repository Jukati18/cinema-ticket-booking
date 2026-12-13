import { z } from 'zod';
import { ApiError } from '../utils/api-error.js';
import { assertKnownQueryKeys, parsePagination, parseSort, parseUuidParam } from '../utils/query.js';

const MOVIE_FORMATS = new Set(['2D', '3D', 'IMAX']);
const TIME_SLOTS = new Set(['morning', 'afternoon', 'evening', 'night']);
const SHOWTIME_STATUSES = new Set(['scheduled', 'on_sale', 'closed', 'started', 'completed']);
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATETIME_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/;

const SHOWTIME_SORT_ALLOW_LIST = {
  startTime: 'st.starts_at',
  priceFromAmount: 'price_from_amount',
};

const isoDateTimeString = z
  .string()
  .trim()
  .refine((val) => ISO_DATETIME_REGEX.test(val) && !Number.isNaN(Date.parse(val)), {
    message: 'Must be a valid ISO-8601 timestamp with timezone',
  });

export const createShowtimeSchema = z
  .object({
    movieId: z.uuid(),
    auditoriumId: z.uuid(),
    format: z.enum(['2D', '3D', 'IMAX']),
    startTime: isoDateTimeString,
    endTime: isoDateTimeString.optional(),
    status: z.enum(['scheduled', 'on_sale']).optional().default('scheduled'),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.endTime !== undefined && Date.parse(data.endTime) <= Date.parse(data.startTime)) {
      ctx.addIssue({
        code: 'custom',
        path: ['endTime'],
        message: 'endTime must be after startTime',
      });
    }
  });

export const updateShowtimeSchema = z
  .object({
    format: z.enum(['2D', '3D', 'IMAX']).optional(),
    startTime: isoDateTimeString.optional(),
    endTime: isoDateTimeString.optional(),
    status: z.enum(['scheduled', 'on_sale', 'closed', 'started', 'completed']).optional(),
  })
  .strict()
  .refine((val) => Object.keys(val).length > 0, {
    message: 'At least one showtime field must be provided',
  });

export function parseVietnamCalendarDate(rawDate, field = 'date') {
  const value = String(rawDate);
  if (!DATE_REGEX.test(value)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid date parameter', [
      { field, code: 'invalid_date', message: `${field} must follow YYYY-MM-DD` },
    ]);
  }

  const parsedUtc = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsedUtc.getTime()) || parsedUtc.toISOString().slice(0, 10) !== value) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid calendar date', [
      { field, code: 'invalid_date', message: `${field} must be a valid calendar date (YYYY-MM-DD)` },
    ]);
  }

  const startUtc = new Date(`${value}T00:00:00.000+07:00`);
  const endUtc = new Date(startUtc.getTime() + 86_400_000);
  return { date: value, startUtc, endUtc };
}

function parseFormats(rawFormat) {
  const value = String(rawFormat);
  if (!value.trim()) {
    throw new ApiError(400, 'INVALID_QUERY', 'Invalid format filter', [
      { field: 'format', code: 'invalid_format', message: 'format must not be empty' },
    ]);
  }

  const parts = value.split(',').map((part) => part.trim());
  if (parts.some((part) => !MOVIE_FORMATS.has(part))) {
    throw new ApiError(400, 'INVALID_QUERY', 'Invalid format filter', [
      { field: 'format', code: 'invalid_format', message: 'format values must be in: 2D, 3D, IMAX' },
    ]);
  }

  return [...new Set(parts)];
}

export function parseListShowtimesQuery(query = {}) {
  assertKnownQueryKeys(query, [
    'movieId',
    'cinemaId',
    'date',
    'format',
    'timeSlot',
    'status',
    'sort',
    'page',
    'pageSize',
  ]);

  const pagination = parsePagination(query);

  const movieId = query.movieId !== undefined ? parseUuidParam(String(query.movieId), 'movieId') : undefined;
  const cinemaId = query.cinemaId !== undefined ? parseUuidParam(String(query.cinemaId), 'cinemaId') : undefined;
  const dateRange = query.date !== undefined ? parseVietnamCalendarDate(query.date) : undefined;
  const formats = query.format !== undefined ? parseFormats(query.format) : undefined;

  let timeSlot;
  if (query.timeSlot !== undefined) {
    const rawSlot = String(query.timeSlot);
    if (!TIME_SLOTS.has(rawSlot)) {
      throw new ApiError(400, 'INVALID_QUERY', 'Invalid timeSlot filter', [
        {
          field: 'timeSlot',
          code: 'invalid_enum',
          message: 'timeSlot must be one of: morning, afternoon, evening, night',
        },
      ]);
    }
    timeSlot = rawSlot;
  }

  let status = 'on_sale';
  if (query.status !== undefined) {
    const rawStatus = String(query.status);
    if (!SHOWTIME_STATUSES.has(rawStatus)) {
      throw new ApiError(400, 'INVALID_QUERY', 'Invalid status filter', [
        {
          field: 'status',
          code: 'invalid_enum',
          message: 'status must be one of: scheduled, on_sale, closed, started, completed',
        },
      ]);
    }
    status = rawStatus;
  }

  const sort = parseSort(query.sort, SHOWTIME_SORT_ALLOW_LIST, 'startTime');

  return {
    ...pagination,
    movieId,
    cinemaId,
    dateRange,
    formats,
    timeSlot,
    status,
    sort,
  };
}
