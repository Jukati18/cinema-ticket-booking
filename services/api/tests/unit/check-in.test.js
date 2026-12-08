import { describe, expect, it } from 'vitest';
import { parseCheckInBody } from '../../src/schemas/check-in.schema.js';
import { isCheckInOpen } from '../../src/services/check-in.service.js';

describe('check-in request and time window', () => {
  it('preserves the case and characters of the credential', () => {
    expect(parseCheckInBody({ qrToken: 'tk_Ab-123' })).toEqual({ qrToken: 'tk_Ab-123' });
  });

  it.each([
    [undefined], [null], [{}], [{ qrToken: 123 }], [{ qrToken: '' }],
    [{ qrToken: 'tk_test\n' }], [{ qrToken: 'tk test' }], [{ qrToken: 'x'.repeat(513) }],
    [{ qrToken: 'tk_test', cinemaId: 'client-supplied-cinema' }],
  ])('rejects an invalid body without returning its content', (body) => {
    expect(() => parseCheckInBody(body)).toThrow(expect.objectContaining({
      status: 400, code: 'VALIDATION_ERROR',
    }));
  });

  const showtime = { startsAt: new Date('2026-12-06T10:00:00Z'), endsAt: new Date('2026-12-06T12:00:00Z') };
  it.each([
    ['09:29:59.999', false],
    ['09:30:00.000', true],
    ['11:59:59.999', true],
    ['12:00:00.000', false],
  ])('at %s UTC, the window is open = %s', (time, expected) => {
    expect(isCheckInOpen(showtime, new Date(`2026-12-06T${time}Z`))).toBe(expected);
  });
});
