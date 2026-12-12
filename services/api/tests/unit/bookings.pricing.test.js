import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  buildComboLines,
  calculateBookingTotals,
  isBookingCancellable,
  maskEmail,
  maskName,
  maskPhone,
  verifyWebhookSignature,
} from "../../src/services/bookings.service.js";

describe("BookingsService pure pricing, combo & helper logic", () => {
  it("calculates seatsAmount when there are no combos", () => {
    const totals = calculateBookingTotals({
      seatLines: [
        { unitPrice: 85000 },
        { unitPrice: 110000 },
        { unitPrice: 190000 },
      ],
      comboLines: [],
    });

    expect(totals).toEqual({
      seatsAmount: 385000,
      combosAmount: 0,
      totalAmount: 385000,
    });
  });

  it("calculates seatsAmount, combosAmount, and totalAmount with multiple combo quantities", () => {
    const totals = calculateBookingTotals({
      seatLines: [{ unitPrice: 90000 }, { unitPrice: 90000 }],
      comboLines: [
        { comboId: "c1", quantity: 2, unitPrice: 65000 },
        { comboId: "c2", quantity: 1, unitPrice: 120000 },
      ],
    });

    expect(totals).toEqual({
      seatsAmount: 180000,
      combosAmount: 250000,
      totalAmount: 430000,
    });
  });

  it("succeeds when expectedTotalAmount exactly matches calculated totalAmount", () => {
    const totals = calculateBookingTotals({
      seatLines: [{ unitPrice: 100000 }],
      comboLines: [{ comboId: "c1", quantity: 3, unitPrice: 50000 }],
      expectedTotalAmount: 250000,
    });

    expect(totals.totalAmount).toBe(250000);
  });

  it("throws 409 PRICE_CHANGED when expectedTotalAmount differs from calculated totalAmount", () => {
    try {
      calculateBookingTotals({
        seatLines: [{ unitPrice: 100000 }],
        comboLines: [{ comboId: "c1", quantity: 1, unitPrice: 55000 }],
        expectedTotalAmount: 150000,
      });
      expect.fail("Expected PRICE_CHANGED error");
    } catch (err) {
      expect(err.status).toBe(409);
      expect(err.code).toBe("PRICE_CHANGED");
      expect(err.details[0].field).toBe("expectedTotalAmount");
    }
  });

  it("buildComboLines maps active DB combos and converts string/numeric price to Number", () => {
    const lines = buildComboLines(
      [
        { comboId: "combo-1", quantity: 2 },
        { comboId: "combo-2", quantity: 1 },
      ],
      [
        { id: "combo-1", price: "79000", is_active: true },
        { id: "combo-2", price: 119000, is_active: true },
      ],
    );

    expect(lines).toEqual([
      { comboId: "combo-1", quantity: 2, unitPrice: 79000 },
      { comboId: "combo-2", quantity: 1, unitPrice: 119000 },
    ]);
  });

  it("buildComboLines throws 422 COMBO_NOT_AVAILABLE for missing or inactive combos", () => {
    expect(() =>
      buildComboLines(
        [{ comboId: "combo-missing", quantity: 1 }],
        [{ id: "combo-1", price: 50000, is_active: true }],
      ),
    ).toThrowError(/no longer offered/i);

    expect(() =>
      buildComboLines(
        [{ comboId: "combo-inactive", quantity: 1 }],
        [{ id: "combo-inactive", price: 50000, is_active: false }],
      ),
    ).toThrowError(/no longer offered/i);
  });

  it("isBookingCancellable allows cancellation >= 120 minutes before showtime when confirmed and unused", () => {
    const now = new Date("2026-12-12T10:00:00.000Z");
    const exactCutoffStart = new Date(
      now.getTime() + 120 * 60_000,
    ).toISOString();

    expect(
      isBookingCancellable(
        {
          bookingStatus: "confirmed",
          showtimeStatus: "on_sale",
          showtimeStartsAt: exactCutoffStart,
          tickets: [{ status: "issued" }],
        },
        now,
      ),
    ).toBe(true);
  });

  it("isBookingCancellable rejects within 120m cutoff, non-confirmed status, closed showtime, or used ticket", () => {
    const now = new Date("2026-12-12T10:00:00.000Z");
    const tooCloseStart = new Date(now.getTime() + 119 * 60_000).toISOString();
    const farStart = new Date(now.getTime() + 180 * 60_000).toISOString();

    expect(
      isBookingCancellable(
        {
          bookingStatus: "confirmed",
          showtimeStatus: "on_sale",
          showtimeStartsAt: tooCloseStart,
          tickets: [],
        },
        now,
      ),
    ).toBe(false);

    expect(
      isBookingCancellable(
        {
          bookingStatus: "pending_payment",
          showtimeStatus: "on_sale",
          showtimeStartsAt: farStart,
          tickets: [],
        },
        now,
      ),
    ).toBe(false);

    expect(
      isBookingCancellable(
        {
          bookingStatus: "confirmed",
          showtimeStatus: "closed",
          showtimeStartsAt: farStart,
          tickets: [],
        },
        now,
      ),
    ).toBe(false);

    expect(
      isBookingCancellable(
        {
          bookingStatus: "confirmed",
          showtimeStatus: "on_sale",
          showtimeStartsAt: farStart,
          tickets: [{ status: "used" }],
        },
        now,
      ),
    ).toBe(false);
  });

  it("masks guest name, email, and phone consistently", () => {
    expect(maskName("Nguyen Van A")).toBe("N***** V** *");
    expect(maskEmail("guest@example.com")).toBe("g****@example.com");
    expect(maskEmail("a@b.co")).toBe("a*@b.co");
    expect(maskPhone("0901234567")).toBe("090****567");
    expect(maskPhone("123456")).toBe("******");
  });

  it("verifyWebhookSignature accepts valid HMAC within 5 minutes and rejects invalid or expired ones", () => {
    const secret = "test-webhook-secret";
    const now = new Date("2026-12-12T12:00:00.000Z");
    const ts = String(Math.floor(now.getTime() / 1000));
    const rawBody = JSON.stringify({
      eventId: "evt-1",
      type: "payment.succeeded",
    });
    const sig = createHmac("sha256", secret)
      .update(`${ts}.${rawBody}`)
      .digest("hex");

    expect(() =>
      verifyWebhookSignature({
        secret,
        timestamp: ts,
        signature: sig,
        rawBody,
        now,
      }),
    ).not.toThrow();

    const expiredTs = String(Math.floor(now.getTime() / 1000) - 301);
    const expiredSig = createHmac("sha256", secret)
      .update(`${expiredTs}.${rawBody}`)
      .digest("hex");
    expect(() =>
      verifyWebhookSignature({
        secret,
        timestamp: expiredTs,
        signature: expiredSig,
        rawBody,
        now,
      }),
    ).toThrowError(/outside the allowed 5-minute window/i);

    expect(() =>
      verifyWebhookSignature({
        secret,
        timestamp: ts,
        signature: "bad-sig",
        rawBody,
        now,
      }),
    ).toThrowError(/does not match payload/i);
  });
});
