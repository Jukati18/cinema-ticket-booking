import { z } from 'zod';
import { ApiError } from '../utils/api-error.js';
import { assertKnownQueryKeys, parsePagination } from '../utils/query.js';

const MOVIE_FORMATS = ['2D', '3D', 'IMAX'];
const SEAT_TYPES = ['standard', 'vip', 'couple'];
const FORMAT_SET = new Set(MOVIE_FORMATS);
const SEAT_TYPE_SET = new Set(SEAT_TYPES);

export const createComboSchema = z
  .object({
    name: z.string().trim().min(2).max(150),
    description: z.union([z.string().trim().max(500), z.null()]).optional().default(null),
    priceAmount: z.number().int().min(0).max(10_000_000),
    isActive: z.boolean().optional().default(true),
  })
  .strict();

export const updateComboSchema = z
  .object({
    name: z.string().trim().min(2).max(150).optional(),
    description: z.union([z.string().trim().max(500), z.null()]).optional(),
    priceAmount: z.number().int().min(0).max(10_000_000).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((val) => Object.keys(val).length > 0, {
    message: 'At least one combo field must be provided',
  });

const ticketPriceItemSchema = z
  .object({
    format: z.enum(MOVIE_FORMATS),
    seatType: z.enum(SEAT_TYPES),
    priceAmount: z.number().int().min(0).max(10_000_000),
    isActive: z.boolean().optional().default(true),
  })
  .strict();

export const upsertTicketPricesSchema = z
  .object({
    prices: z.array(ticketPriceItemSchema).min(1).max(9),
  })
  .strict()
  .superRefine((data, ctx) => {
    const seen = new Set();
    data.prices.forEach((item, idx) => {
      const key = `${item.format}:${item.seatType}`;
      if (seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: ['prices', idx, 'seatType'],
          message: `Duplicate ticket price entry for ${item.format} / ${item.seatType}`,
        });
      }
      seen.add(key);
    });
  });

export const updateTicketPriceSchema = z
  .object({
    priceAmount: z.number().int().min(0).max(10_000_000).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((val) => Object.keys(val).length > 0, {
    message: 'At least one ticket price field must be provided',
  });

export function parseListCombosQuery(query = {}) {
  assertKnownQueryKeys(query, ['page', 'pageSize']);
  return parsePagination(query);
}

export function parseListTicketPricesQuery(query = {}) {
  assertKnownQueryKeys(query, ['format', 'seatType', 'includeInactive', 'page', 'pageSize']);
  const pagination = parsePagination(query);

  let format;
  if (query.format !== undefined) {
    const raw = String(query.format);
    if (!FORMAT_SET.has(raw)) {
      throw new ApiError(400, 'INVALID_QUERY', 'Invalid format filter', [
        { field: 'format', code: 'invalid_enum', message: 'format must be one of: 2D, 3D, IMAX' },
      ]);
    }
    format = raw;
  }

  let seatType;
  if (query.seatType !== undefined) {
    const raw = String(query.seatType);
    if (!SEAT_TYPE_SET.has(raw)) {
      throw new ApiError(400, 'INVALID_QUERY', 'Invalid seatType filter', [
        { field: 'seatType', code: 'invalid_enum', message: 'seatType must be one of: standard, vip, couple' },
      ]);
    }
    seatType = raw;
  }

  let includeInactive = false;
  if (query.includeInactive !== undefined) {
    const raw = String(query.includeInactive);
    if (raw !== 'true' && raw !== 'false') {
      throw new ApiError(400, 'INVALID_QUERY', 'Invalid includeInactive parameter', [
        { field: 'includeInactive', code: 'invalid_boolean', message: 'includeInactive must be true or false' },
      ]);
    }
    includeInactive = raw === 'true';
  }

  return {
    ...pagination,
    format,
    seatType,
    includeInactive,
  };
}
