import { z } from 'zod';

export const idempotencyKeySchema = z.uuid();

export const createPaymentSchema = z
  .object({
    bookingId: z.uuid(),
    method: z.enum(['mock_card', 'mock_wallet']),
    totalAmount: z.number().int().min(1),
    expiresAt: z.iso.datetime(),
  })
  .strict();

export const createRefundSchema = z
  .object({
    paymentId: z.uuid(),
    bookingId: z.uuid(),
    totalAmount: z.number().int().min(1),
    reason: z.enum(['booking_cancelled', 'payment_expired']),
  })
  .strict();