import { z } from 'zod';

const singleLine = (label, maxLength) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(maxLength, `${label} must be at most ${maxLength} characters`)
    .refine((value) => !/[\r\n]/.test(value), `${label} must be a single line`);

const recipientSchema = z
  .object({
    email: z.string().trim().max(254).email().transform((value) => value.toLowerCase()),
    fullName: singleLine('Recipient full name', 100).pipe(z.string().min(2)),
  })
  .strict();

const showtimeSchema = z
  .object({
    movieTitle: singleLine('Movie title', 200),
    cinemaName: singleLine('Cinema name', 150),
    auditoriumName: singleLine('Auditorium name', 100),
    format: singleLine('Movie format', 30),
    startTime: z.iso.datetime({ offset: true }),
  })
  .strict();

export const bookingConfirmationSchema = z
  .object({
    recipient: recipientSchema,
    bookingCode: z.string().regex(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/, 'Booking code is invalid'),
    showtime: showtimeSchema,
    seatLabels: z.array(singleLine('Seat label', 20)).min(1).max(8),
  })
  .strict();
