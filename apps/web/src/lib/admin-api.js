import { request } from './http';
import { authenticatedRequest } from './account-api';

const enc = encodeURIComponent;

function buildQuery(params = {}) {
  return new URLSearchParams(
    Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== ''),
  ).toString();
}

function pickDefined(source, keys) {
  const result = {};
  for (const key of keys) {
    if (source[key] !== undefined) result[key] = source[key];
  }
  return result;
}

async function authRequest(path, options = {}) {
  return authenticatedRequest(request, path, options);
}

async function fetchAllPages(path, params = {}, signal) {
  const qs = buildQuery({ ...params, page: 1, pageSize: 100 });
  const first = await authRequest(`${path}?${qs}`, { signal });
  if (!first?.meta) return first?.data ?? [];
  const totalPages = first.meta.totalPages || 1;
  if (totalPages <= 1) return first.data;
  const rest = await Promise.all(
    Array.from({ length: totalPages - 1 }, (_, index) => {
      const nextQs = buildQuery({ ...params, page: index + 2, pageSize: 100 });
      return authRequest(`${path}?${nextQs}`, { signal });
    }),
  );
  return [...first.data, ...rest.flatMap((page) => page.data)];
}

export const SHOWTIME_STATUS_SEQUENCE = ['scheduled', 'on_sale', 'started', 'completed'];

export const adminApi = {
  // --- Cinemas ---
  async listCinemas(signal) {
    const rows = await fetchAllPages('/cinemas', {}, signal);
    return rows.map((cinema) => ({ ...cinema, isActive: cinema.isActive ?? true }));
  },

  async getCinema(cinemaId, signal) {
    const { data } = await authRequest(`/cinemas/${enc(cinemaId)}`, { signal });
    return { ...data, isActive: data.isActive ?? true };
  },

  async createCinema(input) {
    const payload = {
      name: input.name.trim(),
      address: input.address.trim(),
      city: input.city.trim(),
      isActive: input.isActive ?? true,
    };
    const { data } = await authRequest('/cinemas', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return data;
  },

  async updateCinema(cinemaId, updates) {
    const payload = pickDefined(
      {
        name: updates.name?.trim(),
        address: updates.address?.trim(),
        city: updates.city?.trim(),
        isActive: updates.isActive,
      },
      ['name', 'address', 'city', 'isActive'],
    );
    const { data } = await authRequest(`/cinemas/${enc(cinemaId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return data;
  },

  async deleteCinema(cinemaId) {
    await authRequest(`/cinemas/${enc(cinemaId)}`, { method: 'DELETE' });
  },

  // --- Screening Rooms / Auditoriums (/screens) ---
  async listScreens(cinemaId, signal) {
    return fetchAllPages('/screens', cinemaId ? { cinemaId } : {}, signal);
  },

  async getScreen(screenId, signal) {
    const { data } = await authRequest(`/screens/${enc(screenId)}`, { signal });
    return data;
  },

  async createScreen(input) {
    const payload = {
      cinemaId: input.cinemaId,
      name: input.name.trim(),
      isActive: input.isActive ?? true,
      seats: (input.seats || []).map((seat) => ({
        rowLabel: seat.rowLabel,
        seatNumber: seat.seatNumber,
        rowPosition: seat.rowPosition,
        columnPosition: seat.columnPosition,
        type: seat.type,
        isActive: seat.isActive ?? true,
      })),
    };
    const { data } = await authRequest('/screens', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return data;
  },

  async updateScreen(screenId, updates) {
    const payload = pickDefined(
      {
        name: updates.name?.trim(),
        isActive: updates.isActive,
      },
      ['name', 'isActive'],
    );
    const { data } = await authRequest(`/screens/${enc(screenId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return data;
  },

  async updateScreenSeats(screenId, seats) {
    const payload = {
      seats: seats.map((seat) => ({
        id: seat.id,
        type: seat.type,
        isActive: Boolean(seat.isActive),
      })),
    };
    const { data } = await authRequest(`/screens/${enc(screenId)}/seats`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return data;
  },

  async deleteScreen(screenId) {
    await authRequest(`/screens/${enc(screenId)}`, { method: 'DELETE' });
  },

  // --- Movies & Genres ---
  async listMovies(signal) {
    return fetchAllPages('/movies', {}, signal);
  },

  async getMovie(movieId, signal) {
    const { data } = await authRequest(`/movies/${enc(movieId)}`, { signal });
    return data;
  },

  async createMovie(input) {
    const payload = {
      title: input.title.trim(),
      synopsis: (input.synopsis ?? '').trim(),
      durationMinutes: Number(input.durationMinutes),
      posterUrl: input.posterUrl?.trim() || null,
      ageClassification: input.ageClassification || null,
      trailerUrl: input.trailerUrl?.trim() || null,
      status: input.status || 'active',
      genreIds: input.genreIds ?? [],
    };
    const { data } = await authRequest('/movies', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return data;
  },

  async updateMovie(movieId, updates) {
    const payload = pickDefined(
      {
        title: updates.title !== undefined ? updates.title.trim() : undefined,
        synopsis: updates.synopsis !== undefined ? updates.synopsis.trim() : undefined,
        durationMinutes: updates.durationMinutes !== undefined ? Number(updates.durationMinutes) : undefined,
        posterUrl: updates.posterUrl !== undefined ? (updates.posterUrl?.trim() || null) : undefined,
        ageClassification: updates.ageClassification !== undefined ? (updates.ageClassification || null) : undefined,
        trailerUrl: updates.trailerUrl !== undefined ? (updates.trailerUrl?.trim() || null) : undefined,
        status: updates.status,
        genreIds: updates.genreIds,
      },
      ['title', 'synopsis', 'durationMinutes', 'posterUrl', 'ageClassification', 'trailerUrl', 'status', 'genreIds'],
    );
    const { data } = await authRequest(`/movies/${enc(movieId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return data;
  },

  async deleteMovie(movieId) {
    await authRequest(`/movies/${enc(movieId)}`, { method: 'DELETE' });
  },

  async listGenres(signal) {
    try {
      const rows = await fetchAllPages('/genres', {}, signal);
      return { supported: true, items: rows };
    } catch (error) {
      if (error?.status === 404 || error?.code === 'NOT_FOUND') {
        return { supported: false, items: [] };
      }
      throw error;
    }
  },

  async createGenre(input) {
    const { data } = await authRequest('/genres', {
      method: 'POST',
      body: JSON.stringify({ name: input.name.trim() }),
    });
    return data;
  },

  async updateGenre(genreId, input) {
    const { data } = await authRequest(`/genres/${enc(genreId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ name: input.name.trim() }),
    });
    return data;
  },

  async deleteGenre(genreId) {
    await authRequest(`/genres/${enc(genreId)}`, { method: 'DELETE' });
  },

  // --- Showtimes & Ticket Prices ---
  async listShowtimes({ cinemaId, movieId, date, status } = {}, signal) {
    if (status && status !== 'all') {
      return fetchAllPages('/showtimes', { cinemaId, movieId, date, status, sort: 'startTime' }, signal);
    }
    const groups = await Promise.all(
      ['scheduled', 'on_sale', 'closed', 'started', 'completed'].map((st) =>
        fetchAllPages('/showtimes', { cinemaId, movieId, date, status: st, sort: 'startTime' }, signal),
      ),
    );
    const seen = new Map();
    for (const item of groups.flat()) {
      seen.set(item.id, item);
    }
    return [...seen.values()].sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime));
  },

  async getShowtime(showtimeId, signal) {
    const { data } = await authRequest(`/showtimes/${enc(showtimeId)}`, { signal });
    return data;
  },

  async createShowtime(input) {
    const payload = {
      movieId: input.movieId,
      auditoriumId: input.auditoriumId,
      format: input.format,
      startTime: input.startTime,
      ...(input.endTime ? { endTime: input.endTime } : {}),
      status: input.status || 'scheduled',
    };
    const { data } = await authRequest('/showtimes', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return data;
  },

  async updateShowtime(showtimeId, updates) {
    const payload = pickDefined(
      {
        format: updates.format,
        startTime: updates.startTime,
        endTime: updates.endTime,
        status: updates.status,
      },
      ['format', 'startTime', 'endTime', 'status'],
    );
    const { data } = await authRequest(`/showtimes/${enc(showtimeId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return data;
  },

  async deleteShowtime(showtimeId) {
    await authRequest(`/showtimes/${enc(showtimeId)}`, { method: 'DELETE' });
  },

  async listTicketPrices({ format, seatType, includeInactive = true } = {}, signal) {
    return fetchAllPages(
      '/ticket-prices',
      {
        format,
        seatType,
        includeInactive: includeInactive ? 'true' : 'false',
      },
      signal,
    );
  },

  async upsertTicketPrices(prices) {
    const payload = {
      prices: prices.map((item) => ({
        format: item.format,
        seatType: item.seatType,
        priceAmount: Number(item.priceAmount),
        isActive: item.isActive ?? true,
      })),
    };
    const { data } = await authRequest('/ticket-prices', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return data;
  },

  async updateTicketPrice(priceId, updates) {
    const payload = pickDefined(
      {
        priceAmount: updates.priceAmount !== undefined ? Number(updates.priceAmount) : undefined,
        isActive: updates.isActive,
      },
      ['priceAmount', 'isActive'],
    );
    const { data } = await authRequest(`/ticket-prices/${enc(priceId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return data;
  },

  // --- Combos ---
  async listCombos(signal) {
    const rows = await fetchAllPages('/combos', {}, signal);
    return rows.map((combo) => ({ ...combo, isActive: combo.isActive ?? true }));
  },

  async createCombo(input) {
    const payload = {
      name: input.name.trim(),
      description: input.description?.trim() || null,
      priceAmount: Number(input.priceAmount),
      isActive: input.isActive ?? true,
    };
    const { data } = await authRequest('/combos', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return data;
  },

  async updateCombo(comboId, updates) {
    const payload = pickDefined(
      {
        name: updates.name !== undefined ? updates.name.trim() : undefined,
        description: updates.description !== undefined ? (updates.description?.trim() || null) : undefined,
        priceAmount: updates.priceAmount !== undefined ? Number(updates.priceAmount) : undefined,
        isActive: updates.isActive,
      },
      ['name', 'description', 'priceAmount', 'isActive'],
    );
    const { data } = await authRequest(`/combos/${enc(comboId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return data;
  },

  async deleteCombo(comboId) {
    await authRequest(`/combos/${enc(comboId)}`, { method: 'DELETE' });
  },

  // --- Users & Role Management ---
  async listUsers(signal) {
    try {
      const items = await fetchAllPages('/users', {}, signal);
      return { supported: true, items };
    } catch (error) {
      if (error?.status === 404 || error?.code === 'NOT_FOUND') {
        return { supported: false, items: [] };
      }
      throw error;
    }
  },

  async updateUser(userId, updates) {
    const payload = pickDefined(
      {
        role: updates.role,
        cinemaId: updates.cinemaId,
        status: updates.status,
      },
      ['role', 'cinemaId', 'status'],
    );
    const { data } = await authRequest(`/users/${enc(userId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return data;
  },

  // --- Check-in & Audience Operations (SCRUM-43) ---
  async checkInTicket(qrToken) {
    const { data } = await authRequest('/tickets/check-in', {
      method: 'POST',
      body: JSON.stringify({ qrToken: qrToken.trim() }),
    });
    return data;
  },

  async getShowtimeSeats(showtimeId, signal) {
    const { data } = await authRequest(`/showtimes/${enc(showtimeId)}/seats`, { signal });
    return data;
  },

  async getShowtimeAudience(showtimeId, signal) {
    const { data } = await authRequest(`/showtimes/${enc(showtimeId)}/audience`, { signal });
    return { supported: true, ...data };
  },

  // --- Operational Reports (UC21) ---
  async getRevenueReport({ fromDate, toDate, cinemaId, movieId } = {}, signal) {
    const qs = buildQuery({ fromDate, toDate, cinemaId, movieId });
    const { data } = await authRequest(`/reports/revenue${qs ? `?${qs}` : ''}`, { signal });
    return { supported: true, ...data };
  },

  // --- Bookings Management (SCRUM-57) ---
  async listBookings({ cinemaId, status, date, q } = {}, signal) {
    try {
      const items = await fetchAllPages(
        '/bookings',
        {
          cinemaId,
          status: status && status !== 'all' ? status : undefined,
          date,
          q,
        },
        signal,
      );
      return { supported: true, items };
    } catch (error) {
      if (error?.status === 404 || error?.code === 'NOT_FOUND') {
        return { supported: false, items: [] };
      }
      throw error;
    }
  },

  async getBookingDetail(bookingId, signal) {
    const { data } = await authRequest(`/bookings/${enc(bookingId)}`, { signal });
    return data;
  },

  async lookupBooking({ bookingCode, email }) {
    const { data } = await authRequest('/bookings/lookup', {
      method: 'POST',
      body: JSON.stringify({
        bookingCode: bookingCode.trim().toUpperCase(),
        email: email.trim(),
      }),
    });
    return data;
  },

  async cancelBooking(bookingId) {
    const { data } = await authRequest(`/bookings/${enc(bookingId)}/cancellation`, {
      method: 'POST',
      headers: {
        'Idempotency-Key': crypto.randomUUID(),
      },
    });
    return data;
  },
};