/**
 * UC22 background cleanup job:
 * Atomically expires stale seat_holds and pending_payment bookings past their deadline
 * and releases showtime_seats using scoped updates (`current_hold_id IN (...)`).
 */
export async function expireStaleHoldsAndBookings(db, { now = new Date(), batchSize = 100 } = {}) {
  return db.transaction(async (trx) => {
    const staleHolds = await trx('seat_holds')
      .where('status', 'active')
      .andWhere('expires_at', '<=', now)
      .orderBy('expires_at', 'asc')
      .limit(batchSize)
      .forUpdate()
      .skipLocked()
      .select('id');

    const holdIds = staleHolds.map((h) => h.id);
    let releasedSeats = 0;
    let expiredBookings = 0;

    if (holdIds.length > 0) {
      releasedSeats = await trx('showtime_seats')
        .where('status', 'held')
        .whereIn('current_hold_id', holdIds)
        .update({
          status: 'available',
          current_hold_id: null,
          updated_at: now,
        });

      expiredBookings += await trx('bookings')
        .whereIn('seat_hold_id', holdIds)
        .andWhere('status', 'pending_payment')
        .update({
          status: 'expired',
          payment_id: null,
          updated_at: now,
        });

      await trx('seat_holds')
        .whereIn('id', holdIds)
        .andWhere('status', 'active')
        .update({
          status: 'expired',
          updated_at: now,
        });
    }

    // Also sweep any pending_payment bookings whose hold already transitioned to expired
    const staleBookings = await trx('bookings')
      .where('status', 'pending_payment')
      .andWhere('payment_due_at', '<=', now)
      .orderBy('payment_due_at', 'asc')
      .limit(batchSize)
      .forUpdate()
      .skipLocked()
      .select('id');

    if (staleBookings.length > 0) {
      expiredBookings += await trx('bookings')
        .whereIn(
          'id',
          staleBookings.map((b) => b.id),
        )
        .andWhere('status', 'pending_payment')
        .update({
          status: 'expired',
          payment_id: null,
          updated_at: now,
        });
    }

    return {
      expiredHolds: holdIds.length,
      expiredBookings,
      releasedSeats: Number(releasedSeats),
    };
  });
}

export function startHoldExpiryJob(db, { intervalMs = 10_000, logger } = {}) {
  let running = false;

  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const result = await expireStaleHoldsAndBookings(db);
      if (logger && (result.expiredHolds > 0 || result.expiredBookings > 0)) {
        logger.info(result, 'Expired stale holds and pending bookings');
      }
    } catch (error) {
      if (logger) {
        logger.error({ err: error }, 'Hold expiry cleanup job failed');
      }
    } finally {
      running = false;
    }
  };

  const timer = setInterval(tick, intervalMs);
  timer.unref();

  return {
    tick,
    stop() {
      clearInterval(timer);
    },
  };
}
