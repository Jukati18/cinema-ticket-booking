import { z } from 'zod';
import { ApiError } from '../utils/api-error.js';
import { assertKnownQueryKeys, parseBody } from '../utils/query.js';

export const seatHoldBodySchema = z
  .object({
    seatIds: z.array(z.uuid()).min(1, 'At least one seatId is required'),
  })
  .strict();

export function parseSeatMapQuery(query = {}) {
  assertKnownQueryKeys(query, []);
}

export function parseSeatHoldBody(body) {
  const parsed = parseBody(seatHoldBodySchema, body);

  const uniqueSeatIds = [];
  const firstIndexBySeatId = new Map();

  parsed.seatIds.forEach((seatId, index) => {
    if (!firstIndexBySeatId.has(seatId)) {
      firstIndexBySeatId.set(seatId, index);
      uniqueSeatIds.push(seatId);
    }
  });

  if (uniqueSeatIds.length > 8) {
    throw new ApiError(422, 'SEAT_LIMIT_EXCEEDED', 'Total seat capacity cannot exceed 8 per hold');
  }

  return {
    seatIds: uniqueSeatIds,
    firstIndexBySeatId,
  };
}
