import { extractCityFromAddress } from './catalog.service.js';
import { ApiError } from '../utils/api-error.js';
import { buildPaginationMeta } from '../utils/query.js';

const ALLOWED_STATUS_TRANSITIONS = {
  scheduled: new Set(['scheduled', 'on_sale', 'closed']),
  on_sale: new Set(['on_sale', 'closed', 'started']),
  closed: new Set(['closed', 'on_sale', 'started']),
  started: new Set(['started', 'completed']),
  completed: new Set(['completed']),
};

function toIsoString(value) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toShowtimeMovieRef(row) {
  return {
    id: row.movie_id,
    title: row.movie_title,
    posterUrl: row.movie_poster_url ?? null,
    durationMinutes: row.movie_duration_minutes,
    ageClassification: row.movie_age_classification ?? null,
  };
}

function toShowtimeSummaryDto(row) {
  return {
    id: row.id,
    movie: toShowtimeMovieRef(row),
    cinema: {
      id: row.cinema_id,
      name: row.cinema_name,
    },
    auditorium: {
      id: row.auditorium_id,
      name: row.auditorium_name,
    },
    format: row.format,
    startTime: toIsoString(row.starts_at),
    endTime: toIsoString(row.ends_at),
    status: row.status,
    priceFromAmount: Number(row.price_from_amount),
    availableSeats: Number(row.available_seats),
  };
}

function toShowtimeDetailDto(row) {
  return {
    id: row.id,
    movie: toShowtimeMovieRef(row),
    cinema: {
      id: row.cinema_id,
      name: row.cinema_name,
      address: row.cinema_address,
      city: extractCityFromAddress(row.cinema_address, row.cinema_city),
    },
    auditorium: {
      id: row.auditorium_id,
      name: row.auditorium_name,
    },
    format: row.format,
    startTime: toIsoString(row.starts_at),
    endTime: toIsoString(row.ends_at),
    status: row.status,
    seatPrices: (row.seatPrices ?? []).map((price) => ({
      seatType: price.seat_type,
      priceAmount: Number(price.amount),
    })),
    availableSeats: Number(row.available_seats),
    totalSeats: Number(row.total_seats),
  };
}

export class ShowtimesService {
  constructor(showtimesRepository) {
    this.showtimesRepository = showtimesRepository;
  }

  async resolveShowtimeCinemaId(showtimeId) {
    return this.showtimesRepository.findCinemaIdForShowtime(showtimeId);
  }

  async listShowtimes(params) {
    const { rows, totalItems } = await this.showtimesRepository.listPublicShowtimes(params);
    return {
      data: rows.map(toShowtimeSummaryDto),
      meta: buildPaginationMeta(params.page, params.pageSize, totalItems),
    };
  }

  async getShowtimeById(showtimeId) {
    const row = await this.showtimesRepository.findPublicShowtimeById(showtimeId);
    if (!row) {
      throw new ApiError(404, 'NOT_FOUND', 'Showtime not found');
    }
    return {
      data: toShowtimeDetailDto(row),
    };
  }

  async createShowtime(input, auth) {
    const auditorium = await this.showtimesRepository.findAuditoriumWithCinema(input.auditoriumId);
    if (!auditorium || (auth && auth.role !== 'admin' && auditorium.cinema_id !== auth.cinemaId)) {
      throw new ApiError(404, 'NOT_FOUND', 'Auditorium not found');
    }
    if (!auditorium.auditorium_is_active || !auditorium.cinema_is_active) {
      throw new ApiError(409, 'CONFLICT', 'Cannot schedule showtime in an inactive auditorium or cinema');
    }
    if (Number(auditorium.active_seat_count) === 0) {
      throw new ApiError(409, 'CONFLICT', 'Auditorium has no active seats configured');
    }

    const movie = await this.showtimesRepository.findMovieForScheduling(input.movieId);
    if (!movie) {
      throw new ApiError(404, 'NOT_FOUND', 'Movie not found');
    }
    if (movie.status !== 'active') {
      throw new ApiError(409, 'CONFLICT', 'Cannot schedule showtime for an inactive movie');
    }

    if (input.status === 'on_sale') {
      const priceCount = await this.showtimesRepository.countActivePricesForFormat(input.format);
      if (priceCount === 0) {
        throw new ApiError(409, 'CONFLICT', `No active ticket prices configured for format ${input.format}`);
      }
    }

    const startsAt = new Date(input.startTime);
    const endsAt = input.endTime
      ? new Date(input.endTime)
      : new Date(startsAt.getTime() + Number(movie.duration_minutes) * 60_000);

    try {
      const created = await this.showtimesRepository.createShowtimeWithSeats({
        movieId: input.movieId,
        auditoriumId: input.auditoriumId,
        format: input.format,
        startsAt,
        endsAt,
        status: input.status,
      });
      return {
        data: toShowtimeDetailDto(created),
      };
    } catch (error) {
      if (error?.code === '23P01') {
        throw new ApiError(
          409,
          'SHOWTIME_OVERLAP',
          'Showtime overlaps with another screening in the same auditorium',
        );
      }
      throw error;
    }
  }

  async updateShowtime(showtimeId, updates) {
    const existing = await this.showtimesRepository.findShowtimeById(showtimeId, { publicOnly: false });
    if (!existing) {
      throw new ApiError(404, 'NOT_FOUND', 'Showtime not found');
    }

    if (updates.status !== undefined) {
      const allowedNext = ALLOWED_STATUS_TRANSITIONS[existing.status] ?? new Set();
      if (!allowedNext.has(updates.status)) {
        throw new ApiError(
          409,
          'CONFLICT',
          `Invalid showtime status transition from ${existing.status} to ${updates.status}`,
        );
      }
    }

    const nextFormat = updates.format ?? existing.format;
    const nextStartsAt = updates.startTime ? new Date(updates.startTime) : new Date(existing.starts_at);
    const nextEndsAt = updates.endTime ? new Date(updates.endTime) : new Date(existing.ends_at);

    if (nextEndsAt.getTime() <= nextStartsAt.getTime()) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'endTime must be after startTime', [
        { field: 'endTime', code: 'invalid_time_range', message: 'endTime must be after startTime' },
      ]);
    }

    const scheduleOrFormatChanged =
      updates.format !== undefined || updates.startTime !== undefined || updates.endTime !== undefined;
    if (scheduleOrFormatChanged) {
      if (['started', 'completed'].includes(existing.status)) {
        throw new ApiError(409, 'CONFLICT', 'Cannot reschedule or reformat a started or completed showtime');
      }
      if (await this.showtimesRepository.hasActiveHoldsOrBookings(showtimeId)) {
        throw new ApiError(409, 'CONFLICT', 'Cannot reschedule or reformat a showtime with active holds or bookings');
      }
    }

    const nextStatus = updates.status ?? existing.status;
    if (nextStatus === 'on_sale') {
      const auditorium = await this.showtimesRepository.findAuditoriumWithCinema(existing.auditorium_id);
      const priceCount = await this.showtimesRepository.countActivePricesForFormat(nextFormat);
      if (!auditorium || Number(auditorium.active_seat_count) === 0 || priceCount === 0) {
        throw new ApiError(409, 'CONFLICT', 'Showtime lacks active seats or ticket pricing to open sales');
      }
    }

    try {
      const updated = await this.showtimesRepository.updateShowtime(showtimeId, {
        format: updates.format,
        startsAt: updates.startTime ? nextStartsAt : undefined,
        endsAt: updates.endTime ? nextEndsAt : undefined,
        status: updates.status,
      });
      return {
        data: toShowtimeDetailDto(updated),
      };
    } catch (error) {
      if (error?.code === '23P01') {
        throw new ApiError(
          409,
          'SHOWTIME_OVERLAP',
          'Showtime overlaps with another screening in the same auditorium',
        );
      }
      throw error;
    }
  }

  async deleteShowtime(showtimeId) {
    const existing = await this.showtimesRepository.findShowtimeById(showtimeId, { publicOnly: false });
    if (!existing) {
      throw new ApiError(404, 'NOT_FOUND', 'Showtime not found');
    }

    if (['started', 'completed'].includes(existing.status)) {
      throw new ApiError(409, 'CONFLICT', 'Cannot delete a started or completed showtime');
    }

    if (await this.showtimesRepository.hasAnyHoldsOrBookings(showtimeId)) {
      throw new ApiError(409, 'CONFLICT', 'Cannot delete showtime with existing holds or bookings');
    }

    try {
      await this.showtimesRepository.deleteShowtime(showtimeId);
    } catch (error) {
      if (error?.code === '23503') {
        throw new ApiError(409, 'CONFLICT', 'Cannot delete showtime because it is referenced by holds or bookings');
      }
      throw error;
    }
  }
}
