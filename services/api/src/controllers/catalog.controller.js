import {
  createCinemaSchema,
  createGenreSchema,
  createMovieSchema,
  parseListCinemasQuery,
  parseListGenresQuery,
  parseListMoviesQuery,
  updateCinemaSchema,
  updateGenreSchema,
  updateMovieSchema,
} from '../schemas/catalog.schema.js';
import { parseBody, parseUuidParam } from '../utils/query.js';

function isAdminOrManager(req) {
  return ['admin', 'manager'].includes(req.auth?.role);
}

export function createCatalogController(catalogService) {
  return {
    listCinemas: async (req, res, next) => {
      try {
        const query = parseListCinemasQuery(req.query);
        const payload = await catalogService.listCinemas({
          ...query,
          includeInactive: query.includeInactive && isAdminOrManager(req),
        });
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    getCinemaById: async (req, res, next) => {
      try {
        const cinemaId = parseUuidParam(req.params.cinemaId, 'cinemaId');
        const payload = await catalogService.getCinemaById(cinemaId, {
          includeInactive: isAdminOrManager(req),
        });
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    createCinema: async (req, res, next) => {
      try {
        const body = parseBody(createCinemaSchema, req.body);
        const payload = await catalogService.createCinema(body);
        res.location(`/api/v1/cinemas/${payload.data.id}`).status(201).json(payload);
      } catch (error) {
        next(error);
      }
    },

    updateCinema: async (req, res, next) => {
      try {
        const cinemaId = parseUuidParam(req.params.cinemaId, 'cinemaId');
        const body = parseBody(updateCinemaSchema, req.body);
        const payload = await catalogService.updateCinema(cinemaId, body);
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    deleteCinema: async (req, res, next) => {
      try {
        const cinemaId = parseUuidParam(req.params.cinemaId, 'cinemaId');
        await catalogService.deleteCinema(cinemaId);
        res.status(204).end();
      } catch (error) {
        next(error);
      }
    },

    listMovies: async (req, res, next) => {
      try {
        const query = parseListMoviesQuery(req.query);
        const payload = await catalogService.listMovies({
          ...query,
          includeInactive: query.includeInactive && isAdminOrManager(req),
        });
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    getMovieById: async (req, res, next) => {
      try {
        const movieId = parseUuidParam(req.params.movieId, 'movieId');
        const payload = await catalogService.getMovieById(movieId, {
          includeInactive: isAdminOrManager(req),
        });
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    createMovie: async (req, res, next) => {
      try {
        const body = parseBody(createMovieSchema, req.body);
        const payload = await catalogService.createMovie(body);
        res.location(`/api/v1/movies/${payload.data.id}`).status(201).json(payload);
      } catch (error) {
        next(error);
      }
    },

    updateMovie: async (req, res, next) => {
      try {
        const movieId = parseUuidParam(req.params.movieId, 'movieId');
        const body = parseBody(updateMovieSchema, req.body);
        const payload = await catalogService.updateMovie(movieId, body);
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    deleteMovie: async (req, res, next) => {
      try {
        const movieId = parseUuidParam(req.params.movieId, 'movieId');
        await catalogService.deleteMovie(movieId);
        res.status(204).end();
      } catch (error) {
        next(error);
      }
    },

    listGenres: async (req, res, next) => {
      try {
        const query = parseListGenresQuery(req.query);
        const payload = await catalogService.listGenres(query);
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    getGenreById: async (req, res, next) => {
      try {
        const genreId = parseUuidParam(req.params.genreId, 'genreId');
        const payload = await catalogService.getGenreById(genreId);
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    createGenre: async (req, res, next) => {
      try {
        const body = parseBody(createGenreSchema, req.body);
        const payload = await catalogService.createGenre(body);
        res.location(`/api/v1/genres/${payload.data.id}`).status(201).json(payload);
      } catch (error) {
        next(error);
      }
    },

    updateGenre: async (req, res, next) => {
      try {
        const genreId = parseUuidParam(req.params.genreId, 'genreId');
        const body = parseBody(updateGenreSchema, req.body);
        const payload = await catalogService.updateGenre(genreId, body);
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    deleteGenre: async (req, res, next) => {
      try {
        const genreId = parseUuidParam(req.params.genreId, 'genreId');
        await catalogService.deleteGenre(genreId);
        res.status(204).end();
      } catch (error) {
        next(error);
      }
    },
  };
}
