import bcrypt from 'bcryptjs';
import { ID, uuid, sha256 } from '../seed-data/ids.js';
import { ticketPrices, combos } from '../seed-data/reference-data.js';

/**
 * Seed 03: Demo users + sample holds, bookings, tickets and payment_events (idempotent).
 * Controlled by SEED_DEMO (default "true"). Demo password for all accounts: Cinema@123.
 */
export async function seed(knex) {
  if (String(process.env.SEED_DEMO ?? 'true').toLowerCase() === 'false') {
    return;
  }

  const now = new Date();
  const minAgo = (m) => new Date(now.getTime() - m * 60e3);
  const minAhead = (m) => new Date(now.getTime() + m * 60e3);
  const dayAgo = (d) => new Date(now.getTime() - d * 24 * 3600e3);

  // 1. 7 demo users matching ERD Authentication sheet
  const passwordHash = bcrypt.hashSync('Cinema@123', 10);
  const users = [
    { id: ID.user(1), email: 'an@example.test', full_name: 'Nguyễn Văn An', phone: '0900000001', role: 'customer', cinema_id: null, status: 'active', email_verified_at: dayAgo(10) },
    { id: ID.user(2), email: 'binh@example.test', full_name: 'Trần Thị Bình', phone: '0900000002', role: 'customer', cinema_id: null, status: 'active', email_verified_at: null },
    { id: ID.user(3), email: 'staff@example.test', full_name: 'Lê Minh Châu', phone: '0900000003', role: 'staff', cinema_id: ID.cinema(1), status: 'active', email_verified_at: dayAgo(10) },
    { id: ID.user(4), email: 'manager@example.test', full_name: 'Phạm Quốc Duy', phone: '0900000004', role: 'manager', cinema_id: ID.cinema(1), status: 'active', email_verified_at: dayAgo(10) },
    { id: ID.user(5), email: 'admin@example.test', full_name: 'Võ Thanh Hà', phone: null, role: 'admin', cinema_id: null, status: 'active', email_verified_at: dayAgo(10) },
    { id: ID.user(6), email: 'locked@example.test', full_name: 'Hoàng Minh Khoa', phone: '0900000006', role: 'customer', cinema_id: null, status: 'locked', email_verified_at: dayAgo(9) },
    { id: ID.user(7), email: 'mai@example.test', full_name: 'Đỗ Thị Mai', phone: '0900000007', role: 'customer', cinema_id: null, status: 'active', email_verified_at: dayAgo(8) },
  ];

  await knex('users')
    .insert(users.map((u) => ({ ...u, password_hash: passwordHash })))
    .onConflict('id')
    .ignore();

  // Skip demo bookings if already seeded (idempotent).
  const existing = await knex('bookings').where({ booking_code: 'CB7K3M9P' }).first();
  if (existing) {
    return;
  }

  const priceMap = new Map(ticketPrices.map(([f, s, a]) => [`${f}:${s}`, a]));
  const comboMap = new Map(combos.map((c) => [c.n, c]));

  const completedSt = await knex('showtimes')
    .where({ status: 'completed' })
    .orderBy('starts_at', 'desc')
    .first();

  const onSaleShowtimes = await knex('showtimes')
    .where({ status: 'on_sale' })
    .andWhere('starts_at', '>', minAhead(240))
    .orderBy('starts_at', 'asc')
    .limit(4);

  if (!completedSt || onSaleShowtimes.length < 3) {
    return;
  }

  const [stFuture1, stFuture2, stFuture3] = onSaleShowtimes;

  async function pickSeats(showtimeId, seatTypes, offset = 0) {
    const rows = await knex('showtime_seats as ss')
      .join('seats as s', 's.id', 'ss.seat_id')
      .where('ss.showtime_id', showtimeId)
      .where('ss.status', 'available')
      .where('s.is_active', true)
      .whereIn('s.seat_type', seatTypes)
      .orderBy(['s.row_position', 's.column_position'])
      .select('ss.id as showtime_seat_id', 's.seat_type');
    return rows.slice(offset, offset + 2);
  }

  async function seedBookingScenario(cfg) {
    const {
      code,
      showtime,
      userId,
      contactName,
      contactEmail,
      contactPhone,
      holdStatus,
      holdToken,
      holdCreatedAt,
      holdExpiresAt,
      bookingStatus,
      seatTypes,
      seatOffset = 0,
      seatCount = 2,
      comboItems = [],
      refundStatus = 'none',
      ticketStatus = null,
    } = cfg;

    const picked = (await pickSeats(showtime.id, seatTypes, seatOffset)).slice(0, seatCount);
    if (picked.length === 0) return;

    const holdId = uuid(`demo_hold:${code}`);
    const bookingId = uuid(`demo_booking:${code}`);
    const paymentId = ['confirmed', 'cancelled'].includes(bookingStatus) ? uuid(`demo_payment:${code}`) : null;

    const seatUnitPrices = picked.map((p) => priceMap.get(`${showtime.format}:${p.seat_type}`) || 75000);
    const seatsAmount = seatUnitPrices.reduce((sum, v) => sum + v, 0);
    const combosAmount = comboItems.reduce((sum, ci) => sum + comboMap.get(ci.n).price * ci.qty, 0);
    const totalAmount = seatsAmount + combosAmount;
    const refundedAmount = refundStatus === 'succeeded' ? totalAmount : 0;

    await knex.transaction(async (trx) => {
      await trx('seat_holds').insert({
        id: holdId,
        showtime_id: showtime.id,
        user_id: userId,
        hold_token_hash: sha256(holdToken),
        status: holdStatus,
        created_at: holdCreatedAt,
        expires_at: holdExpiresAt,
      });

      const paidAt = ['confirmed', 'cancelled'].includes(bookingStatus) ? new Date(holdCreatedAt.getTime() + 90e3) : null;
      const cancelledAt = bookingStatus === 'cancelled' ? new Date(holdCreatedAt.getTime() + 300e3) : null;

      await trx('bookings').insert({
        id: bookingId,
        seat_hold_id: holdId,
        booking_code: code,
        user_id: userId,
        showtime_id: showtime.id,
        contact_name: contactName,
        contact_email: contactEmail,
        contact_phone: contactPhone,
        status: bookingStatus,
        created_at: new Date(holdCreatedAt.getTime() + 30e3),
        payment_due_at: holdExpiresAt,
        payment_id: paymentId,
        paid_at: paidAt,
        cancelled_at: cancelledAt,
        seats_amount: seatsAmount,
        combos_amount: combosAmount,
        total_amount: totalAmount,
        refund_status: refundStatus,
        refunded_amount: refundedAmount,
      });

      const bookingSeatRows = picked.map((p, idx) => ({
        id: uuid(`demo_bs:${code}:${idx}`),
        booking_id: bookingId,
        showtime_seat_id: p.showtime_seat_id,
        unit_price: seatUnitPrices[idx],
      }));
      await trx('booking_seats').insert(bookingSeatRows);

      if (comboItems.length > 0) {
        await trx('booking_combos').insert(
          comboItems.map((ci) => ({
            id: uuid(`demo_bc:${code}:${ci.n}`),
            booking_id: bookingId,
            combo_id: ID.combo(ci.n),
            quantity: ci.qty,
            unit_price: comboMap.get(ci.n).price,
          })),
        );
      }

      if (bookingStatus === 'confirmed') {
        await trx('showtime_seats')
          .whereIn('id', picked.map((p) => p.showtime_seat_id))
          .update({ status: 'booked', current_hold_id: null, current_booking_id: bookingId });
      } else if (bookingStatus === 'pending_payment' && holdStatus === 'active') {
        await trx('showtime_seats')
          .whereIn('id', picked.map((p) => p.showtime_seat_id))
          .update({ status: 'held', current_hold_id: holdId, current_booking_id: null });
      }

      if (ticketStatus) {
        await trx('tickets').insert(
          bookingSeatRows.map((bs, idx) => ({
            id: uuid(`demo_tk:${code}:${idx}`),
            booking_seat_id: bs.id,
            qr_token: `tk_demo_${code.toLowerCase()}_${idx + 1}`,
            status: ticketStatus,
            issued_at: paidAt,
            checked_in_at: ticketStatus === 'used' ? new Date(showtime.starts_at.getTime() - 10 * 60e3) : null,
            checked_in_by: ticketStatus === 'used' ? ID.user(3) : null,
          })),
        );
      }

      if (paymentId) {
        await trx('payment_events').insert({
          event_id: uuid(`demo_ev_pay:${code}`),
          booking_id: bookingId,
          payment_id: paymentId,
          refund_id: null,
          event_type: 'payment.succeeded',
          amount: totalAmount,
          occurred_at: paidAt,
          processed_at: paidAt,
        });
      }
      if (refundStatus === 'succeeded') {
        await trx('payment_events').insert({
          event_id: uuid(`demo_ev_ref:${code}`),
          booking_id: bookingId,
          payment_id: paymentId,
          refund_id: uuid(`demo_refund:${code}`),
          event_type: 'refund.succeeded',
          amount: totalAmount,
          occurred_at: cancelledAt,
          processed_at: cancelledAt,
        });
      }
    });
  }

  // Confirmed + checked-in (completed showtime, customer U01)
  await seedBookingScenario({
    code: 'CB2N4R8T',
    showtime: completedSt,
    userId: ID.user(1),
    contactName: 'Nguyễn Văn An',
    contactEmail: 'an@example.test',
    contactPhone: '0900000001',
    holdStatus: 'consumed',
    holdToken: 'bk_demo_token_01',
    holdCreatedAt: new Date(completedSt.starts_at.getTime() - 120 * 60e3),
    holdExpiresAt: new Date(completedSt.starts_at.getTime() - 113 * 60e3),
    bookingStatus: 'confirmed',
    seatTypes: ['standard'],
    comboItems: [{ n: 1, qty: 2 }],
    ticketStatus: 'used',
  });

  // Confirmed guest booking (matches OpenAPI bookingCode CB7K3M9P, eligible for lookup & cancellation)
  await seedBookingScenario({
    code: 'CB7K3M9P',
    showtime: stFuture1,
    userId: null,
    contactName: 'Khách vãng lai Demo',
    contactEmail: 'guest@example.test',
    contactPhone: '0901000003',
    holdStatus: 'consumed',
    holdToken: 'bk_demo_token_02',
    holdCreatedAt: minAgo(30),
    holdExpiresAt: minAgo(23),
    bookingStatus: 'confirmed',
    seatTypes: ['vip'],
    comboItems: [{ n: 2, qty: 1 }],
    ticketStatus: 'issued',
  });

  // Confirmed couple-seat booking (1 couple seat = 1 QR ticket for 2 people)
  await seedBookingScenario({
    code: 'CB3P5S9V',
    showtime: stFuture2,
    userId: ID.user(7),
    contactName: 'Đỗ Thị Mai',
    contactEmail: 'mai@example.test',
    contactPhone: '0900000007',
    holdStatus: 'consumed',
    holdToken: 'bk_demo_token_03',
    holdCreatedAt: minAgo(25),
    holdExpiresAt: minAgo(18),
    bookingStatus: 'confirmed',
    seatTypes: ['couple'],
    seatCount: 1,
    comboItems: [{ n: 2, qty: 1 }],
    ticketStatus: 'issued',
  });

  // Cancelled + refund succeeded
  await seedBookingScenario({
    code: 'CB4Q6T2W',
    showtime: stFuture1,
    userId: ID.user(1),
    contactName: 'Nguyễn Văn An',
    contactEmail: 'an@example.test',
    contactPhone: '0900000001',
    holdStatus: 'consumed',
    holdToken: 'bk_demo_token_04',
    holdCreatedAt: minAgo(60),
    holdExpiresAt: minAgo(53),
    bookingStatus: 'cancelled',
    seatTypes: ['standard'],
    comboItems: [{ n: 1, qty: 1 }],
    refundStatus: 'succeeded',
    ticketStatus: 'cancelled',
  });

  // Pending payment with active 6-minute hold
  await seedBookingScenario({
    code: 'CB5R7U3X',
    showtime: stFuture1,
    userId: ID.user(7),
    contactName: 'Đỗ Thị Mai',
    contactEmail: 'mai@example.test',
    contactPhone: '0900000007',
    holdStatus: 'active',
    holdToken: 'bk_demo_token_05',
    holdCreatedAt: minAgo(1),
    holdExpiresAt: minAhead(6),
    bookingStatus: 'pending_payment',
    seatTypes: ['standard'],
    comboItems: [],
    ticketStatus: null,
  });

  // Expired guest booking
  await seedBookingScenario({
    code: 'CB6S8V4Y',
    showtime: stFuture3,
    userId: null,
    contactName: 'Khách hết hạn Demo',
    contactEmail: 'expired@example.test',
    contactPhone: '0901000008',
    holdStatus: 'expired',
    holdToken: 'bk_demo_token_06',
    holdCreatedAt: minAgo(20),
    holdExpiresAt: minAgo(13),
    bookingStatus: 'expired',
    seatTypes: ['vip'],
    comboItems: [{ n: 1, qty: 1 }],
    ticketStatus: null,
  });

  // Standalone active hold (not converted to booking yet) for seat-map "held" demo
  const standaloneSeats = await pickSeats(stFuture2.id, ['standard'], 0);
  if (standaloneSeats.length > 0) {
    const holdId = uuid('demo_hold:standalone_active');
    await knex.transaction(async (trx) => {
      await trx('seat_holds').insert({
        id: holdId,
        showtime_id: stFuture2.id,
        user_id: null,
        hold_token_hash: sha256('bk_demo_standalone_hold'),
        status: 'active',
        created_at: minAgo(1),
        expires_at: minAhead(6),
      });
      await trx('showtime_seats')
        .whereIn('id', standaloneSeats.map((s) => s.showtime_seat_id))
        .update({ status: 'held', current_hold_id: holdId, current_booking_id: null });
    });
  }
}
