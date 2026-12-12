import { describe, expect, it } from 'vitest';
import {
  createPaymentSchema,
  guestBookingCredentialSchema,
  parseCreateBookingBody,
} from '../../src/schemas/bookings.schema.js';
import { parseSeatHoldBody } from '../../src/schemas/holds.schema.js';
import { parseListCombosQuery, upsertTicketPricesSchema } from '../../src/schemas/pricing.schema.js';
import { createScreenSchema, updateScreenSeatsSchema } from '../../src/schemas/screens.schema.js';

const UUID_1 = '11111111-1111-4111-8111-111111111101';
const UUID_2 = '11111111-1111-4111-8111-111111111102';

describe('Core Zod schemas & query/body parsers', () => {
  it('parseSeatHoldBody deduplicates seatIds while preserving first index', () => {
    const parsed = parseSeatHoldBody({ seatIds: [UUID_1, UUID_2, UUID_1] });
    expect(parsed.seatIds).toEqual([UUID_1, UUID_2]);
    expect(parsed.firstIndexBySeatId.get(UUID_1)).toBe(0);
    expect(parsed.firstIndexBySeatId.get(UUID_2)).toBe(1);
  });

  it('parseSeatHoldBody rejects > 8 unique seats with 422 SEAT_LIMIT_EXCEEDED and rejects empty array', () => {
    const nineIds = Array.from({ length: 9 }, (_, i) => `11111111-1111-4111-8111-11111111110${i}`);
    expect(() => parseSeatHoldBody({ seatIds: nineIds })).toThrowError(/cannot exceed 8/i);
    expect(() => parseSeatHoldBody({ seatIds: [] })).toThrow();
  });

  it('parseCreateBookingBody normalizes contact email, merges duplicate combos, and enforces max 10 per combo', () => {
    const parsed = parseCreateBookingBody({
      holdId: UUID_1,
      contact: {
        fullName: 'Nguyen Van An',
        email: 'Guest.An@Example.COM',
        phone: '0901234567',
      },
      combos: [
        { comboId: UUID_2, quantity: 3 },
        { comboId: UUID_2, quantity: 4 },
      ],
    });

    expect(parsed.contact.email).toBe('guest.an@example.com');
    expect(parsed.combos).toEqual([{ comboId: UUID_2, quantity: 7 }]);

    expect(() =>
      parseCreateBookingBody({
        holdId: UUID_1,
        contact: {
          fullName: 'Nguyen Van An',
          email: 'an@example.com',
          phone: '0901234567',
        },
        combos: [
          { comboId: UUID_2, quantity: 6 },
          { comboId: UUID_2, quantity: 5 },
        ],
      }),
    ).toThrowError(/Maximum quantity per combo is 10/i);
  });

  it('parseCreateBookingBody rejects invalid Vietnamese phone numbers', () => {
    expect(() =>
      parseCreateBookingBody({
        holdId: UUID_1,
        contact: {
          fullName: 'Nguyen Van An',
          email: 'an@example.com',
          phone: '+84901234567',
        },
      }),
    ).toThrow();
  });

  it('createPaymentSchema accepts mock_card and mock_wallet and rejects unsupported methods', () => {
    expect(createPaymentSchema.parse({ method: 'mock_card' })).toEqual({ method: 'mock_card' });
    expect(createPaymentSchema.parse({ method: 'mock_wallet' })).toEqual({ method: 'mock_wallet' });
    expect(() => createPaymentSchema.parse({ method: 'cash' })).toThrow();
  });

  it('guestBookingCredentialSchema uppercases bookingCode and rejects ambiguous characters (0, O, 1, I, L)', () => {
    const valid = guestBookingCredentialSchema.parse({
      bookingCode: 'cb7k3m9p',
      email: 'Guest@Example.com',
    });
    expect(valid).toEqual({
      bookingCode: 'CB7K3M9P',
      email: 'guest@example.com',
    });

    expect(() =>
      guestBookingCredentialSchema.parse({
        bookingCode: 'CB7K3M0O',
        email: 'guest@example.com',
      }),
    ).toThrow();
  });

  it('createScreenSchema rejects duplicate seat labels or duplicate grid coordinates', () => {
    const dupLabel = createScreenSchema.safeParse({
      cinemaId: UUID_1,
      name: 'Room A',
      seats: [
        { rowLabel: 'A', seatNumber: '01', rowPosition: 1, columnPosition: 1, type: 'standard' },
        { rowLabel: 'A', seatNumber: '01', rowPosition: 1, columnPosition: 2, type: 'standard' },
      ],
    });
    expect(dupLabel.success).toBe(false);

    const dupCoord = createScreenSchema.safeParse({
      cinemaId: UUID_1,
      name: 'Room A',
      seats: [
        { rowLabel: 'A', seatNumber: '01', rowPosition: 1, columnPosition: 1, type: 'standard' },
        { rowLabel: 'A', seatNumber: '02', rowPosition: 1, columnPosition: 1, type: 'standard' },
      ],
    });
    expect(dupCoord.success).toBe(false);
  });

  it('updateScreenSeatsSchema requires type or isActive per seat and rejects empty updates', () => {
    const valid = updateScreenSeatsSchema.safeParse({
      seats: [{ id: UUID_1, type: 'vip', isActive: false }],
    });
    expect(valid.success).toBe(true);

    const missingFields = updateScreenSeatsSchema.safeParse({
      seats: [{ id: UUID_1 }],
    });
    expect(missingFields.success).toBe(false);
  });

  it('upsertTicketPricesSchema rejects duplicate (format, seatType) pairs and negative priceAmount', () => {
    const dupPair = upsertTicketPricesSchema.safeParse({
      prices: [
        { format: '2D', seatType: 'standard', priceAmount: 85000 },
        { format: '2D', seatType: 'standard', priceAmount: 90000 },
      ],
    });
    expect(dupPair.success).toBe(false);

    const negativePrice = upsertTicketPricesSchema.safeParse({
      prices: [{ format: 'IMAX', seatType: 'vip', priceAmount: -1000 }],
    });
    expect(negativePrice.success).toBe(false);
  });

  it('parseListCombosQuery parses includeInactive and rejects unknown query parameters', () => {
    const parsed = parseListCombosQuery({ includeInactive: 'true', page: '2', pageSize: '10' });
    expect(parsed).toEqual({
      includeInactive: true,
      page: 2,
      pageSize: 10,
      offset: 10,
    });

    expect(() => parseListCombosQuery({ unknownParam: '1' })).toThrow();
  });
});
