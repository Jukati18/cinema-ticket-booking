import { ApiError } from '../utils/api-error.js';
import { buildPaginationMeta } from '../utils/query.js';

function toScreenSummaryDto(row) {
  return {
    id: row.id,
    cinemaId: row.cinema_id,
    cinemaName: row.cinema_name,
    name: row.name,
    isActive: Boolean(row.is_active),
    totalSeats: Number(row.total_seats ?? 0),
  };
}

function toScreenDetailDto(row) {
  const seats = (row.seats ?? []).map((s) => ({
    id: s.id,
    label: `${s.row_label}${s.seat_number}`,
    rowLabel: s.row_label,
    seatNumber: s.seat_number,
    rowPosition: s.row_position,
    columnPosition: s.column_position,
    type: s.seat_type,
    capacity: Number(s.capacity),
    isActive: Boolean(s.is_active),
  }));

  return {
    id: row.id,
    cinemaId: row.cinema_id,
    cinemaName: row.cinema_name,
    name: row.name,
    isActive: Boolean(row.is_active),
    totalSeats: seats.filter((s) => s.isActive).length,
    seats,
  };
}

export class ScreensService {
  constructor(screensRepository) {
    this.screensRepository = screensRepository;
  }

  async resolveScreenCinemaId(screenId) {
    return this.screensRepository.findCinemaIdForScreen(screenId);
  }

  async listScreens({ cinemaId, page, pageSize, offset }) {
    const { rows, totalItems } = await this.screensRepository.listActiveScreens({ cinemaId, offset, pageSize });
    return {
      data: rows.map(toScreenSummaryDto),
      meta: buildPaginationMeta(page, pageSize, totalItems),
    };
  }

  async getScreenById(screenId) {
    const row = await this.screensRepository.findScreenById(screenId, { activeOnly: true });
    if (!row) {
      throw new ApiError(404, 'NOT_FOUND', 'Screen not found');
    }
    return {
      data: toScreenDetailDto(row),
    };
  }

  async createScreen(input, auth) {
    if (auth && auth.role !== 'admin' && auth.cinemaId !== input.cinemaId) {
      throw new ApiError(404, 'NOT_FOUND', 'Cinema not found');
    }

    const cinema = await this.screensRepository.findCinemaById(input.cinemaId);
    if (!cinema) {
      throw new ApiError(404, 'NOT_FOUND', 'Cinema not found');
    }

    const duplicate = await this.screensRepository.findScreenByCinemaAndName(input.cinemaId, input.name);
    if (duplicate) {
      throw new ApiError(409, 'CONFLICT', 'A screen with this name already exists in the cinema', [
        { field: 'name', code: 'duplicate_name', message: 'Screen name already exists in this cinema' },
      ]);
    }

    try {
      const created = await this.screensRepository.createScreen(input);
      return {
        data: toScreenDetailDto(created),
      };
    } catch (error) {
      if (error?.code === '23505') {
        throw new ApiError(409, 'CONFLICT', 'A screen with this name already exists in the cinema');
      }
      throw error;
    }
  }

  async updateScreen(screenId, updates) {
    const existing = await this.screensRepository.findScreenById(screenId);
    if (!existing) {
      throw new ApiError(404, 'NOT_FOUND', 'Screen not found');
    }

    if (updates.name !== undefined) {
      const duplicate = await this.screensRepository.findScreenByCinemaAndName(
        existing.cinema_id,
        updates.name,
        screenId,
      );
      if (duplicate) {
        throw new ApiError(409, 'CONFLICT', 'A screen with this name already exists in the cinema', [
          { field: 'name', code: 'duplicate_name', message: 'Screen name already exists in this cinema' },
        ]);
      }
    }

    try {
      const updated = await this.screensRepository.updateScreen(screenId, updates);
      return {
        data: toScreenDetailDto(updated),
      };
    } catch (error) {
      if (error?.code === '23505') {
        throw new ApiError(409, 'CONFLICT', 'A screen with this name already exists in the cinema');
      }
      throw error;
    }
  }

  async deleteScreen(screenId) {
    const existing = await this.screensRepository.findScreenById(screenId);
    if (!existing) {
      throw new ApiError(404, 'NOT_FOUND', 'Screen not found');
    }

    const showtimeCount = await this.screensRepository.countShowtimesForScreen(screenId);
    if (showtimeCount > 0) {
      throw new ApiError(409, 'CONFLICT', 'Cannot delete screen with existing showtimes');
    }

    try {
      await this.screensRepository.deleteScreen(screenId);
    } catch (error) {
      if (error?.code === '23503') {
        throw new ApiError(409, 'CONFLICT', 'Cannot delete screen because it is referenced by showtimes');
      }
      throw error;
    }
  }
}
