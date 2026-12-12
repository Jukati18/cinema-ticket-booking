const RETRY_DELAYS_MS = [30_000, 120_000, 600_000];

export async function deliverNextBookingEmail(repository, client, { clock = () => new Date(), logger } = {}) {
  const claim = await repository.claim(clock());
  if (!claim) return false;

  const payload = await repository.getBookingConfirmation(claim.bookingId);
  const result = payload
    ? await client.sendBookingConfirmation(payload)
    : { status: 'rejected', code: 'BOOKING_OR_TICKETS_UNAVAILABLE' };

  let changes;
  if (result.status === 'accepted') {
    changes = { status: 'accepted', accepted_at: clock(), message_id: result.messageId, last_error: null };
  } else {
    const delay = result.status === 'retry' ? RETRY_DELAYS_MS[claim.attempts - 1] : undefined;
    changes = {
      status: delay === undefined ? 'failed' : 'pending',
      next_attempt_at: delay === undefined ? null : new Date(clock().getTime() + delay),
      last_error: result.code,
    };
  }
  const updated = await repository.finish(claim, changes);
  if (updated && changes.status === 'failed') {
    logger?.warn({ bookingId: claim.bookingId, attempts: claim.attempts, code: result.code }, 'Booking email delivery failed');
  }
  return true;
}

export function startBookingEmailJob(repository, client, { logger, intervalMs = 1000 } = {}) {
  let active;
  let stopped = false;
  function tick() {
    if (stopped || active) return;
    active = deliverNextBookingEmail(repository, client, { logger })
      .catch(() => logger?.error('Booking email worker could not complete a delivery'))
      .finally(() => { active = undefined; });
  }
  const timer = setInterval(tick, intervalMs);
  timer.unref();
  tick();
  return {
    async stop() {
      stopped = true;
      clearInterval(timer);
      await active;
    },
  };
}
