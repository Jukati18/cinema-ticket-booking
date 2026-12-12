import { escapeLikePattern } from '../utils/query.js';

export class CatalogRepository {
  constructor(db) {
    this.db = db;
  }

  async listCinemas({ includeInactive = false, offset, pageSize }) {
    const baseQuery = this.db('cinemas');
    if (!includeInactive) {
      baseQuery.where('cinemas.is_active', true);
    }

    const [{ count }] = await baseQuery.clone().count({ count: '*' });
    const rows = await baseQuery
      .clone()
      .select('cinemas.id', 'cinemas.name', 'cinemas.address', 'cinemas.city', 'cinemas.is_active')
      .orderBy('cinemas.name', 'asc')
      .orderBy('cinemas.id', 'asc')
      .limit(pageSize)
      .offset(offset);

    return {
      rows,
      totalItems: Number(count),
    };
  }

  async findCinemaById(cinemaId, { activeOnly = false } = {}) {
    const qb = this.db('cinemas')
      .where('cinemas.id', cinemaId)
      .select('cinemas.id', 'cinemas.name', 'cinemas.address', 'cinemas.city', 'cinemas.is_active');
    if (activeOnly) qb.andWhere('cinemas.is_active', true);
    return (await qb.first()) ?? null;
  }

  async findCinemaByName(name, excludeId = null) {
    const qb = this.db('cinemas').whereRaw('lower(name) = lower(?)', [name]);
    if (excludeId) qb.andWhereNot('id', excludeId);
    return (await qb.first()) ?? null;
  }

  async createCinema({ name, address, city, isActive }) {
    const [row] = await this.db('cinemas')
      .insert({
        name,
        address,
        city,
        is_active: isActive,
      })
      .returning(['id', 'name', 'address', 'city', 'is_active']);
    return row;
  }

  async updateCinema(cinemaId, updates) {
    const patch = { updated_at: this.db.fn.now() };
    if (updates.name !== undefined) patch.name = updates.name;
    if (updates.address !== undefined) patch.address = updates.address;
    if (updates.city !== undefined) patch.city = updates.city;
    if (updates.isActive !== undefined) patch.is_active = updates.isActive;

    const [row] = await this.db('cinemas')
      .where({ id: cinemaId })
      .update(patch)
      .returning(['id', 'name', 'address', 'city', 'is_active']);
    return row ?? null;
  }

  async countAuditoriumsForCinema(cinemaId) {
    const [{ count }] = await this.db('auditoriums').where({ cinema_id: cinemaId }).count({ count: '*' });
    return Number(count);
  }

  async deleteCinema(cinemaId) {
    return this.db('cinemas').where({ id: cinemaId }).del();
  }

  async listMovies({ q, releaseStatus, includeInactive = false, sort, offset, pageSize }) {
    const baseQuery = this.db('movies');
    if (!includeInactive) {
      baseQuery.where('movies.status', 'active');
    }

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
        'movies.status',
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

  async findMovieById(movieId, { activeOnly = false } = {}) {
    const qb = this.db('movies')
      .where('movies.id', movieId)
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
      );
    if (activeOnly) qb.andWhere('movies.status', 'active');

    const row = await qb.first();
    if (!row) return null;

    const genresByMovie = await this.#loadGenresByMovieIds([row.id]);
    return {
      ...row,
      genres: genresByMovie.get(row.id) ?? [],
    };
  }

  async findExistingGenreIds(genreIds) {
    if (genreIds.length === 0) return [];
    const rows = await this.db('genres').whereIn('id', genreIds).select('id');
    return rows.map((r) => r.id);
  }

  async createMovie({ title, synopsis, durationMinutes, posterUrl, ageClassification, trailerUrl, status, genreIds }) {
    const movieId = await this.db.transaction(async (trx) => {
      const [inserted] = await trx('movies')
        .insert({
          title,
          synopsis,
          duration_minutes: durationMinutes,
          poster_url: posterUrl,
          age_classification: ageClassification,
          trailer_url: trailerUrl,
          status,
        })
        .returning(['id']);

      if (genreIds.length > 0) {
        await trx('movie_genres').insert(
          genreIds.map((genreId) => ({
            movie_id: inserted.id,
            genre_id: genreId,
          })),
        );
      }

      return inserted.id;
    });

    return this.findMovieById(movieId);
  }

  async updateMovie(movieId, updates) {
    await this.db.transaction(async (trx) => {
      const patch = { updated_at: trx.fn.now() };
      if (updates.title !== undefined) patch.title = updates.title;
      if (updates.synopsis !== undefined) patch.synopsis = updates.synopsis;
      if (updates.durationMinutes !== undefined) patch.duration_minutes = updates.durationMinutes;
      if (updates.posterUrl !== undefined) patch.poster_url = updates.posterUrl;
      if (updates.ageClassification !== undefined) patch.age_classification = updates.ageClassification;
      if (updates.trailerUrl !== undefined) patch.trailer_url = updates.trailerUrl;
      if (updates.status !== undefined) patch.status = updates.status;

      await trx('movies').where({ id: movieId }).update(patch);

      if (updates.genreIds !== undefined) {
        await trx('movie_genres').where({ movie_id: movieId }).del();
        if (updates.genreIds.length > 0) {
          await trx('movie_genres').insert(
            updates.genreIds.map((genreId) => ({
              movie_id: movieId,
              genre_id: genreId,
            })),
          );
        }
      }
    });

    return this.findMovieById(movieId);
  }

  async countShowtimesForMovie(movieId) {
    const [{ count }] = await this.db('showtimes').where({ movie_id: movieId }).count({ count: '*' });
    return Number(count);
  }

  async deleteMovie(movieId) {
    return this.db('movies').where({ id: movieId }).del();
  }

  async listGenres({ offset, pageSize }) {
    const baseQuery = this.db('genres');
    const [{ count }] = await baseQuery.clone().count({ count: '*' });
    const rows = await baseQuery
      .clone()
      .select('id', 'name')
      .orderBy('name', 'asc')
      .orderBy('id', 'asc')
      .limit(pageSize)
      .offset(offset);

    return {
      rows,
      totalItems: Number(count),
    };
  }

  async findGenreById(genreId) {
    return (await this.db('genres').where({ id: genreId }).select('id', 'name').first()) ?? null;
  }

  async findGenreByName(name, excludeId = null) {
    const qb = this.db('genres').whereRaw('lower(name) = lower(?)', [name]);
    if (excludeId) qb.andWhereNot('id', excludeId);
    return (await qb.first()) ?? null;
  }

  async createGenre({ name }) {
    const [row] = await this.db('genres').insert({ name }).returning(['id', 'name']);
    return row;
  }

  async updateGenre(genreId, { name }) {
    const [row] = await this.db('genres')
      .where({ id: genreId })
      .update({ name, updated_at: this.db.fn.now() })
      .returning(['id', 'name']);
    return row ?? null;
  }

  async countMoviesForGenre(genreId) {
    const [{ count }] = await this.db('movie_genres').where({ genre_id: genreId }).count({ count: '*' });
    return Number(count);
  }

  async deleteGenre(genreId) {
    return this.db('genres').where({ id: genreId }).del();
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
