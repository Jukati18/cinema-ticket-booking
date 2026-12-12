import { z } from 'zod';
import { ApiError } from '../utils/api-error.js';
import { assertKnownQueryKeys, parseBooleanQuery, parsePagination, parseUuidParam } from '../utils/query.js';

const screenSeatInputSchema = z
  .object({
    rowLabel: z.string().trim().min(1).max(3),
    seatNumber: z.string().trim().min(1).max(3),
    rowPosition: z.number().int().min(1).max(50),
    columnPosition: z.number().int().min(1).max(50),
    type: z.enum(['standard', 'vip', 'couple']),
    isActive: z.boolean().optional().default(true),
  })
  .strict();

export const createScreenSchema = z
  .object({
    cinemaId: z.uuid(),
    name: z.string().trim().min(1).max(100),
    isActive: z.boolean().optional().default(true),
    seats: z.array(screenSeatInputSchema).max(500).optional().default([]),
  })
  .strict()
  .superRefine((data, ctx) => {
    const seenLabels = new Set();
    const seenCoords = new Set();

    data.seats.forEach((seat, idx) => {
      const labelKey = `${seat.rowLabel}:${seat.seatNumber}`;
      const coordKey = `${seat.rowPosition}:${seat.columnPosition}`;

      if (seenLabels.has(labelKey)) {
        ctx.addIssue({
          code: 'custom',
          path: ['seats', idx, 'seatNumber'],
          message: `Duplicate seat label ${seat.rowLabel}${seat.seatNumber}`,
        });
      }
      if (seenCoords.has(coordKey)) {
        ctx.addIssue({
          code: 'custom',
          path: ['seats', idx, 'columnPosition'],
          message: `Duplicate seat coordinates (${seat.rowPosition}, ${seat.columnPosition})`,
        });
      }

      seenLabels.add(labelKey);
      seenCoords.add(coordKey);
    });
  });

export const updateScreenSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((val) => Object.keys(val).length > 0, {
    message: 'At least one screen field must be provided',
  });

const updateSeatItemSchema = z
  .object({
    id: z.uuid(),
    type: z.enum(['standard', 'vip', 'couple']).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((val) => val.type !== undefined || val.isActive !== undefined, {
    message: 'At least one of type or isActive must be provided for each seat',
  });

export const updateScreenSeatsSchema = z
  .object({
    seats: z.array(updateSeatItemSchema).min(1).max(500),
  })
  .strict()
  .superRefine((data, ctx) => {
    const seen = new Set();
    data.seats.forEach((seat, idx) => {
      if (seen.has(seat.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['seats', idx, 'id'],
          message: `Duplicate seat id ${seat.id}`,
        });
      }
      seen.add(seat.id);
    });
  });

export function parseListScreensQuery(query = {}) {
  assertKnownQueryKeys(query, ['cinemaId', 'includeInactive', 'page', 'pageSize']);
  const pagination = parsePagination(query);
  const cinemaId = query.cinemaId !== undefined ? parseUuidParam(String(query.cinemaId), 'cinemaId') : undefined;
  const includeInactive = parseBooleanQuery(query.includeInactive, 'includeInactive');
  return { ...pagination, cinemaId, includeInactive };
}

export function ensureValidScreenParam(rawId) {
  if (!rawId) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Missing screenId parameter');
  }
  return parseUuidParam(rawId, 'screenId');
}
