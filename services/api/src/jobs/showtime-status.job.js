/**
 * Background job that advances showtime lifecycle statuses based on current time:
 * - (on_sale | closed) -> started   when starts_at <= now < ends_at
 * - (on_sale | closed | started) -> completed when ends_at <= now
 *
 * `scheduled` showtimes are intentionally excluded because they were never opened for sale.
 */
export async function transitionShowtimeStatuses(db, { now = new Date() } = {}) {
  return db.transaction(async (trx) => {
    const completed = await trx('showtimes')
      .whereIn('status', ['on_sale', 'closed', 'started'])
      .andWhere('ends_at', '<=', now)
      .update({
        status: 'completed',
        updated_at: now,
      });

    const started = await trx('showtimes')
      .whereIn('status', ['on_sale', 'closed'])
      .andWhere('starts_at', '<=', now)
      .andWhere('ends_at', '>', now)
      .update({
        status: 'started',
        updated_at: now,
      });

    return {
      started: Number(started),
      completed: Number(completed),
    };
  });
}

export function startShowtimeStatusJob(db, { intervalMs = 15_000, logger } = {}) {
  let running = false;

  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const result = await transitionShowtimeStatuses(db);
      if (logger && (result.started > 0 || result.completed > 0)) {
        logger.info(result, 'Transitioned showtime statuses');
      }
    } catch (error) {
      if (logger) {
        logger.error({ err: error }, 'Showtime status transition job failed');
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
