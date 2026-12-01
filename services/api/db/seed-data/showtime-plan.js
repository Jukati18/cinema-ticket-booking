import { ID, uuid } from './ids.js';
import { auditoriums, movies } from './reference-data.js';

export const HOUR = 3600e3;
export const DAY = 24 * HOUR;
const VN_OFFSET = 7 * HOUR; // Asia/Ho_Chi_Minh (UTC+7, no DST)

// Start-of-slot in minutes from local midnight (VN).
// Gap >= 210m (3.5h) guarantees no overlap even for the longest movie (135m).
// Covers all 4 contract timeSlots: morning (<12:00), afternoon (12:00-16:59), evening (17:00-21:59), night (>=22:00).
export const SLOTS = [9 * 60, 12 * 60 + 30, 16 * 60, 19 * 60 + 30, 22 * 60 + 30];

export function vnDayStart(nowMs) {
  const d = new Date(nowMs + VN_OFFSET);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - VN_OFFSET;
}

function statusFor(startMs, endMs, nowMs, dayOffset) {
  if (endMs <= nowMs) return 'completed';
  if (startMs <= nowMs) return 'started';
  if (startMs - nowMs < 30 * 60e3) return 'closed';
  if (dayOffset >= 6) return 'scheduled';
  return 'on_sale';
}

/**
 * Deterministic showtime plan from yesterday (-1) through (daysAhead - 1) relative to today (VN).
 */
export function planShowtimes(nowMs, daysAhead = 7) {
  const activeMovies = movies.filter((m) => (m.status || 'active') === 'active');
  const dayStart = vnDayStart(nowMs);
  const list = [];

  for (let off = -1; off < daysAhead; off++) {
    const dateKey = new Date(dayStart + off * DAY + VN_OFFSET).toISOString().slice(0, 10);
    auditoriums.forEach((aud, ai) => {
      SLOTS.forEach((minutes, si) => {
        const movie = activeMovies[(ai * 3 + (off + 1) * 2 + si * 5) % activeMovies.length];
        const format = aud.formats[(off + 1 + si) % aud.formats.length];
        const startMs = dayStart + off * DAY + minutes * 60e3;
        const endMs = startMs + movie.d * 60e3;
        list.push({
          key: `${aud.n}|${off}|${si}`,
          id: uuid(`showtime:${aud.id}:${dateKey}:${si}`),
          movie_id: ID.movie(movie.n),
          movie,
          auditorium: aud,
          auditorium_id: aud.id,
          format,
          starts_at: new Date(startMs),
          ends_at: new Date(endMs),
          status: statusFor(startMs, endMs, nowMs, off),
          dayOffset: off,
          slot: si,
        });
      });
    });
  }
  return list;
}
