import { referenceMetadata } from '@cinema/shared/movie-metadata';
import { ApiError } from '../utils/api-error.js';
import { buildPaginationMeta } from '../utils/query.js';

export function extractCityFromAddress(address, explicitCity) {
  if (explicitCity && explicitCity.trim()) return explicitCity.trim();
  if (!address) return '';
  const parts = String(address).split(',');
  return parts.at(-1).trim();
}

function toCinemaDto(row, { includeAdminFields = false } = {}) {
  const dto = {
    id: row.id,
    name: row.name,
    address: row.address,
    city: extractCityFromAddress(row.address, row.city),
  };
  if (includeAdminFields) {
    dto.isActive = Boolean(row.is_active);
  }
  return dto;
}

function toMovieSummaryDto(row, { includeAdminFields = false } = {}) {
  const dto = {
    ...referenceMetadata(row),
    id: row.id,
    title: row.title,
    posterUrl: row.poster_url ?? null,
    durationMinutes: row.duration_minutes,
    ageClassification: row.age_classification ?? null,
    releaseStatus: row.has_on_sale ? 'now_showing' : 'coming_soon',
    genres: row.genres ?? [],
  };
  if (includeAdminFields) {
    dto.status = row.status;
  }
  return dto;
}

function toGenreDto(row) {
  return {
    id: row.id,
    name: row.name,
  };
}

function toMovieDetailDto(row) {
  return {
    id: row.id,
    title: row.title,
    synopsis: row.synopsis,
    durationMinutes: row.duration_minutes,
    posterUrl: row.poster_url ?? null,
    ageClassification: row.age_classification ?? null,
    trailerUrl: row.trailer_url ?? null,
    ...referenceMetadata(row),
    status: row.status,
    releaseStatus: row.has_on_sale ? 'now_showing' : 'coming_soon',
    genres: row.genres ?? [],
  };
}

export class CatalogService {
  constructor(catalogRepository) {
    this.catalogRepository = catalogRepository;
  }

  async listCinemas({ includeInactive = false, page, pageSize, offset }) {
    const { rows, totalItems } = await this.catalogRepository.listCinemas({ includeInactive, offset, pageSize });
    return {
      data: rows.map((row) => toCinemaDto(row, { includeAdminFields: includeInactive })),
      meta: buildPaginationMeta(page, pageSize, totalItems),
    };
  }

  async getCinemaById(cinemaId, { includeInactive = false } = {}) {
    const row = await this.catalogRepository.findCinemaById(cinemaId, { activeOnly: !includeInactive });
    if (!row) {
      throw new ApiError(404, 'NOT_FOUND', 'Cinema not found');
    }
    return {
      data: toCinemaDto(row, { includeAdminFields: includeInactive }),
    };
  }

  async createCinema(input) {
    const duplicate = await this.catalogRepository.findCinemaByName(input.name);
    if (duplicate) {
      throw new ApiError(409, 'CONFLICT', 'A cinema with this name already exists', [
        { field: 'name', code: 'duplicate_name', message: 'Cinema name already exists' },
      ]);
    }

    const row = await this.catalogRepository.createCinema(input);
    return {
      data: toCinemaDto(row, { includeAdminFields: true }),
    };
  }

  async updateCinema(cinemaId, updates) {
    const existing = await this.catalogRepository.findCinemaById(cinemaId);
    if (!existing) {
      throw new ApiError(404, 'NOT_FOUND', 'Cinema not found');
    }

    if (updates.name !== undefined) {
      const duplicate = await this.catalogRepository.findCinemaByName(updates.name, cinemaId);
      if (duplicate) {
        throw new ApiError(409, 'CONFLICT', 'A cinema with this name already exists', [
          { field: 'name', code: 'duplicate_name', message: 'Cinema name already exists' },
        ]);
      }
    }

    const row = await this.catalogRepository.updateCinema(cinemaId, updates);
    return {
      data: toCinemaDto(row, { includeAdminFields: true }),
    };
  }

  async deleteCinema(cinemaId) {
    const existing = await this.catalogRepository.findCinemaById(cinemaId);
    if (!existing) {
      throw new ApiError(404, 'NOT_FOUND', 'Cinema not found');
    }

    const screenCount = await this.catalogRepository.countAuditoriumsForCinema(cinemaId);
    if (screenCount > 0) {
      throw new ApiError(409, 'CONFLICT', 'Cannot delete cinema while screens are attached to it');
    }

    try {
      await this.catalogRepository.deleteCinema(cinemaId);
    } catch (error) {
      if (error?.code === '23503') {
        throw new ApiError(409, 'CONFLICT', 'Cannot delete cinema because it is referenced by other records');
      }
      throw error;
    }
  }

  async listMovies(params) {
    const includeInactive = Boolean(params.includeInactive);
    const { rows, totalItems } = await this.catalogRepository.listMovies({ ...params, includeInactive });
    return {
      data: rows.map((row) => toMovieSummaryDto(row, { includeAdminFields: includeInactive })),
      meta: buildPaginationMeta(params.page, params.pageSize, totalItems),
    };
  }

  async getMovieById(movieId, { includeInactive = false } = {}) {
    const row = await this.catalogRepository.findMovieById(movieId, { activeOnly: !includeInactive });
    if (!row) {
      throw new ApiError(404, 'NOT_FOUND', 'Movie not found');
    }
    return {
      data: toMovieDetailDto(row),
    };
  }

  async createMovie(input) {
    const uniqueGenreIds = [...new Set(input.genreIds ?? [])];
    await this.#assertGenresExist(uniqueGenreIds);

    const row = await this.catalogRepository.createMovie({
      ...input,
      genreIds: uniqueGenreIds,
    });
    return {
      data: toMovieDetailDto(row),
    };
  }

  async updateMovie(movieId, updates) {
    const existing = await this.catalogRepository.findMovieById(movieId);
    if (!existing) {
      throw new ApiError(404, 'NOT_FOUND', 'Movie not found');
    }

    const normalizedUpdates = { ...updates };
    if (updates.genreIds !== undefined) {
      normalizedUpdates.genreIds = [...new Set(updates.genreIds)];
      await this.#assertGenresExist(normalizedUpdates.genreIds);
    }

    const row = await this.catalogRepository.updateMovie(movieId, normalizedUpdates);
    return {
      data: toMovieDetailDto(row),
    };
  }

  async deleteMovie(movieId) {
    const existing = await this.catalogRepository.findMovieById(movieId);
    if (!existing) {
      throw new ApiError(404, 'NOT_FOUND', 'Movie not found');
    }

    const showtimeCount = await this.catalogRepository.countShowtimesForMovie(movieId);
    if (showtimeCount > 0) {
      throw new ApiError(409, 'CONFLICT', 'Cannot delete movie with existing showtimes');
    }

    try {
      await this.catalogRepository.deleteMovie(movieId);
    } catch (error) {
      if (error?.code === '23503') {
        throw new ApiError(409, 'CONFLICT', 'Cannot delete movie because it is referenced by showtimes');
      }
      throw error;
    }
  }

  async listGenres({ page, pageSize, offset }) {
    const { rows, totalItems } = await this.catalogRepository.listGenres({ offset, pageSize });
    return {
      data: rows.map(toGenreDto),
      meta: buildPaginationMeta(page, pageSize, totalItems),
    };
  }

  async getGenreById(genreId) {
    const row = await this.catalogRepository.findGenreById(genreId);
    if (!row) {
      throw new ApiError(404, 'NOT_FOUND', 'Genre not found');
    }
    return {
      data: toGenreDto(row),
    };
  }

  async createGenre(input) {
    const duplicate = await this.catalogRepository.findGenreByName(input.name);
    if (duplicate) {
      throw new ApiError(409, 'CONFLICT', 'A genre with this name already exists', [
        { field: 'name', code: 'duplicate_name', message: 'Genre name already exists' },
      ]);
    }

    try {
      const row = await this.catalogRepository.createGenre(input);
      return { data: toGenreDto(row) };
    } catch (error) {
      if (error?.code === '23505') {
        throw new ApiError(409, 'CONFLICT', 'A genre with this name already exists', [
          { field: 'name', code: 'duplicate_name', message: 'Genre name already exists' },
        ]);
      }
      throw error;
    }
  }

  async updateGenre(genreId, updates) {
    const existing = await this.catalogRepository.findGenreById(genreId);
    if (!existing) {
      throw new ApiError(404, 'NOT_FOUND', 'Genre not found');
    }

    const duplicate = await this.catalogRepository.findGenreByName(updates.name, genreId);
    if (duplicate) {
      throw new ApiError(409, 'CONFLICT', 'A genre with this name already exists', [
        { field: 'name', code: 'duplicate_name', message: 'Genre name already exists' },
      ]);
    }

    try {
      const row = await this.catalogRepository.updateGenre(genreId, updates);
      return { data: toGenreDto(row) };
    } catch (error) {
      if (error?.code === '23505') {
        throw new ApiError(409, 'CONFLICT', 'A genre with this name already exists', [
          { field: 'name', code: 'duplicate_name', message: 'Genre name already exists' },
        ]);
      }
      throw error;
    }
  }

  async deleteGenre(genreId) {
    const existing = await this.catalogRepository.findGenreById(genreId);
    if (!existing) {
      throw new ApiError(404, 'NOT_FOUND', 'Genre not found');
    }

    const movieCount = await this.catalogRepository.countMoviesForGenre(genreId);
    if (movieCount > 0) {
      throw new ApiError(409, 'CONFLICT', 'Cannot delete genre while movies are attached to it');
    }

    try {
      await this.catalogRepository.deleteGenre(genreId);
    } catch (error) {
      if (error?.code === '23503') {
        throw new ApiError(409, 'CONFLICT', 'Cannot delete genre because it is referenced by movies');
      }
      throw error;
    }
  }

  async #assertGenresExist(genreIds) {
    if (genreIds.length === 0) return;
    const found = await this.catalogRepository.findExistingGenreIds(genreIds);
    if (found.length !== genreIds.length) {
      const foundSet = new Set(found);
      const missing = genreIds.filter((id) => !foundSet.has(id));
      throw new ApiError(
        400,
        'VALIDATION_ERROR',
        'One or more genreIds do not exist',
        missing.map((id) => ({
          field: 'genreIds',
          code: 'invalid_reference',
          message: `Genre ${id} does not exist`,
        })),
      );
    }
  }
}
