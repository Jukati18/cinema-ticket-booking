import { z } from 'zod';
import { ApiError } from '../utils/api-error.js';
import { assertKnownQueryKeys, parseBody, parsePagination, parseUuidParam } from '../utils/query.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHONE_REGEX = /^0[0-9]{9,10}$/;
const BOOKING_CODE_REGEX = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/;
const BOOKING_STATUSES = new Set(['pending_payment', 'confirmed', 'cancelled', 'expired']);

export const guestBookingCredentialSchema = z
  .object({
    bookingCode: z
      .string()
      .trim()
      .transform((val) => val.toUpperCase())
      .refine((val) => BOOKING_CODE_REGEX.test(val), 'Invalid booking code format'),
    email: z
      .string()
      .trim()
      .max(254)
      .email()
      .transform((val) => val.toLowerCase()),
  })
  .strict();

export const createBookingSchema = z
  .object({
    holdId: z.uuid(),
    contact: z
      .object({
        fullName: z.string().trim().min(2).max(100),
        email: z
          .string()
          .trim()
          .max(254)
          .email()
          .transform((val) => val.toLowerCase()),
        phone: z.string().trim().regex(PHONE_REGEX, 'Must be a 10-11 digit Vietnamese phone starting with 0'),
      })
      .strict(),
    combos: z
      .array(
        z
          .object({
            comboId: z.uuid(),
            quantity: z.number().int().min(1),
          })
          .strict(),
      )
      .max(20)
      .optional()
      .default([]),
    promoCode: z.string().trim().min(1).max(64).optional(),
    expectedTotalAmount: z.number().int().min(0).optional(),
  })
  .strict();

export const createPaymentSchema = z
  .object({
    method: z.enum(['mock_card', 'mock_wallet']),
  })
  .strict();

export const paymentWebhookSchema = z
  .object({
    eventId: z.uuid(),
    eventType: z.enum([
      'payment.succeeded',
      'payment.failed',
      'payment.expired',
      'refund.succeeded',
      'refund.failed',
    ]),
    bookingId: z.uuid(),
    paymentId: z.uuid(),
    refundId: z.union([z.uuid(), z.null()]),
    totalAmount: z.number().int().min(0),
    failureCode: z.union([z.string().max(100), z.null()]),
    occurredAt: z.iso.datetime({ offset: true }),
  })
  .strict();

export function parseIdempotencyKeyHeader(req) {
  const key = req.get('idempotency-key')?.trim() ?? '';
  if (!UUID_REGEX.test(key)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Idempotency-Key header must be a valid UUID', [
      {
        field: 'Idempotency-Key',
        code: 'invalid_uuid',
        message: 'Idempotency-Key header is required and must be a valid UUID',
      },
    ]);
  }
  return key;
}

export function parseCreateBookingBody(body) {
  const parsed = parseBody(createBookingSchema, body);

  // Merge duplicate comboIds and enforce max 10 per combo (422 COMBO_QUANTITY_EXCEEDED)
  const merged = new Map();
  parsed.combos.forEach((item, index) => {
    const existing = merged.get(item.comboId);
    if (existing) {
      existing.quantity += item.quantity;
    } else {
      merged.set(item.comboId, { comboId: item.comboId, quantity: item.quantity, index });
    }
  });

  const normalizedCombos = [...merged.values()];
  for (const item of normalizedCombos) {
    if (item.quantity > 10) {
      throw new ApiError(422, 'COMBO_QUANTITY_EXCEEDED', 'Maximum quantity per combo is 10', [
        {
          field: `combos[${item.index}].quantity`,
          code: 'combo_quantity_exceeded',
          message: 'Combo quantity cannot exceed 10',
        },
      ]);
    }
  }

  return {
    ...parsed,
    combos: normalizedCombos.map(({ comboId, quantity }) => ({ comboId, quantity })),
  };
}

export function parseListBookingsQuery(query = {}) {
  assertKnownQueryKeys(query, ['cinemaId', 'showtimeId', 'status', 'q', 'page', 'pageSize']);
  const pagination = parsePagination(query);

  const cinemaId = query.cinemaId !== undefined ? parseUuidParam(String(query.cinemaId), 'cinemaId') : undefined;
  const showtimeId = query.showtimeId !== undefined ? parseUuidParam(String(query.showtimeId), 'showtimeId') : undefined;

  let status;
  if (query.status !== undefined) {
    const rawStatus = String(query.status);
    if (!BOOKING_STATUSES.has(rawStatus)) {
      throw new ApiError(400, 'INVALID_QUERY', 'Invalid status filter', [
        {
          field: 'status',
          code: 'invalid_enum',
          message: 'status must be one of: pending_payment, confirmed, cancelled, expired',
        },
      ]);
    }
    status = rawStatus;
  }

  let q;
  if (query.q !== undefined) {
    const rawQ = String(query.q).trim();
    if (rawQ.length < 1 || rawQ.length > 100) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Search query must be between 1 and 100 characters', [
        {
          field: 'q',
          code: 'invalid_length',
          message: 'q must be between 1 and 100 characters',
        },
      ]);
    }
    q = rawQ;
  }

  return {
    ...pagination,
    cinemaId,
    showtimeId,
    status,
    q,
  };
}
