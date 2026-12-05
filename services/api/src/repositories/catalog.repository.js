import { escapeLikePattern } from '../utils/query.js';

export class CatalogRepository {
  constructor(db) {
    this.db = db;
  }

  async listActiveCinemas({ offset, pageSize }) {
    const baseQuery = this.db('cinemas').where('cinemas.is_active', true);

    const [{ count }] = await baseQuery.clone().count({ count: '*' });
    const rows = await baseQuery
      .clone()
      .select('cinemas.id', 'cinemas.name', 'cinemas.address')
      .orderBy('cinemas.name', 'asc')
      .orderBy('cinemas.id', 'asc')
      .limit(pageSize)
      .offset(offset);

    return {
      rows,
      totalItems: Number(count),
    };
  }

  async listActiveMovies({ q, releaseStatus, sort, offset, pageSize }) {
    const baseQuery = this.db('movies').where('movies.status', 'active');

    if (q) {
      baseQuery.whereRaw("movies.title ILIKE ? ESCAPE '\\'", [`%${escapeLikePattern(q)}%`]);
    }

    if (releaseStatus === 'now_showing') {
      baseQuery.whereExists((qb) => {
        qb.select(1)
          .from('showtimes as st')
          .whereRaw('st.movie_id = movies.id')
          .andWhere('st.status', 'on_sale');
      });
    } else if (releaseStatus === 'coming_soon') {
      baseQuery.whereNotExists((qb) => {
        qb.select(1)
          .from('showtimes as st')
          .whereRaw('st.movie_id = movies.id')
          .andWhere('st.status', 'on_sale');
      });
    }

    const [{ count }] = await baseQuery.clone().count({ count: '*' });

    const dataQuery = baseQuery
      .clone()
      .select(
        'movies.id',
        'movies.title',
        'movies.poster_url',
        'movies.duration_minutes',
        'movies.age_classification',
        this.db.raw(
          `EXISTS (SELECT 1 FROM showtimes st WHERE st.movie_id = movies.id AND st.status = 'on_sale') AS has_on_sale`,
        ),
      );

    for (const item of sort) {
      dataQuery.orderBy(item.column, item.direction);
    }
    dataQuery.orderBy('movies.id', 'asc');

    const rows = await dataQuery.limit(pageSize).offset(offset);
    const genresByMovie = await this.#loadGenresByMovieIds(rows.map((r) => r.id));

    return {
      rows: rows.map((row) => ({ ...row, genres: genresByMovie.get(row.id) ?? [] })),
      totalItems: Number(count),
    };
  }

  async findActiveMovieById(movieId) {
    const row = await this.db('movies')
      .where({ 'movies.id': movieId, 'movies.status': 'active' })
      .select(
        'movies.id',
        'movies.title',
        'movies.synopsis',
        'movies.duration_minutes',
        'movies.poster_url',
        'movies.age_classification',
        'movies.trailer_url',
        'movies.status',
        this.db.raw(
          `EXISTS (SELECT 1 FROM showtimes st WHERE st.movie_id = movies.id AND st.status = 'on_sale') AS has_on_sale`,
        ),
      )
      .first();

    if (!row) return null;

    const genresByMovie = await this.#loadGenresByMovieIds([row.id]);
    return {
      ...row,
      genres: genresByMovie.get(row.id) ?? [],
    };
  }

  async #loadGenresByMovieIds(movieIds) {
    const map = new Map();
    if (movieIds.length === 0) return map;

    const genreRows = await this.db('movie_genres as mg')
      .join('genres as g', 'g.id', 'mg.genre_id')
      .whereIn('mg.movie_id', movieIds)
      .select('mg.movie_id', 'g.id', 'g.name')
      .orderBy('g.name', 'asc')
      .orderBy('g.id', 'asc');

    for (const row of genreRows) {
      if (!map.has(row.movie_id)) map.set(row.movie_id, []);
      map.get(row.movie_id).push({ id: row.id, name: row.name });
    }
    return map;
  }
}
