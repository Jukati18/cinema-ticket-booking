import { ApiError } from '../utils/api-error.js';
import { buildPaginationMeta } from '../utils/query.js';

export function extractCityFromAddress(address, explicitCity) {
  if (explicitCity && explicitCity.trim()) return explicitCity.trim();
  if (!address) return '';
  const parts = String(address).split(',');
  return parts.at(-1).trim();
}

function toCinemaDto(row) {
  return {
    id: row.id,
    name: row.name,
    address: row.address,
    city: extractCityFromAddress(row.address, row.city),
  };
}

function toMovieSummaryDto(row) {
  return {
    id: row.id,
    title: row.title,
    posterUrl: row.poster_url ?? null,
    durationMinutes: row.duration_minutes,
    ageClassification: row.age_classification ?? null,
    releaseStatus: row.has_on_sale ? 'now_showing' : 'coming_soon',
    genres: row.genres ?? [],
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
    status: row.status,
    releaseStatus: row.has_on_sale ? 'now_showing' : 'coming_soon',
    genres: row.genres ?? [],
  };
}

export class CatalogService {
  constructor(catalogRepository) {
    this.catalogRepository = catalogRepository;
  }

  async listCinemas({ page, pageSize, offset }) {
    const { rows, totalItems } = await this.catalogRepository.listActiveCinemas({ offset, pageSize });
    return {
      data: rows.map(toCinemaDto),
      meta: buildPaginationMeta(page, pageSize, totalItems),
    };
  }

  async listMovies(params) {
    const { rows, totalItems } = await this.catalogRepository.listActiveMovies(params);
    return {
      data: rows.map(toMovieSummaryDto),
      meta: buildPaginationMeta(params.page, params.pageSize, totalItems),
    };
  }

  async getMovieById(movieId) {
    const row = await this.catalogRepository.findActiveMovieById(movieId);
    if (!row) {
      throw new ApiError(404, 'NOT_FOUND', 'Movie not found');
    }
    return {
      data: toMovieDetailDto(row),
    };
  }
}
