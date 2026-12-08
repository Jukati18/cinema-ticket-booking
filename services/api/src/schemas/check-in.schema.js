import { z } from 'zod';
import { ApiError } from '../utils/api-error.js';

const checkInSchema = z.strictObject({
  qrToken: z.string().min(1).max(512).refine((value) => !/[^!-~]/.test(value)),
});

export function parseCheckInBody(body) {
  const result = checkInSchema.safeParse(body);
  if (!result.success) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'A valid QR token is required');
  }
  return result.data;
}
