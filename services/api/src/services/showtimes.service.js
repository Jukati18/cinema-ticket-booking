import { extractCityFromAddress } from './catalog.service.js';
import { ApiError } from '../utils/api-error.js';
import { buildPaginationMeta } from '../utils/query.js';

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
}
