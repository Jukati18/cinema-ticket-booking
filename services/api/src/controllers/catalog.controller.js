import {
  createCinemaSchema,
  createMovieSchema,
  parseListCinemasQuery,
  parseListMoviesQuery,
  updateCinemaSchema,
  updateMovieSchema,
} from '../schemas/catalog.schema.js';
import { parseBody, parseUuidParam } from '../utils/query.js';

export function createCatalogController(catalogService) {
  return {
    listCinemas: async (req, res, next) => {
      try {
        const query = parseListCinemasQuery(req.query);
        const payload = await catalogService.listCinemas(query);
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    getCinemaById: async (req, res, next) => {
      try {
        const cinemaId = parseUuidParam(req.params.cinemaId, 'cinemaId');
        const payload = await catalogService.getCinemaById(cinemaId);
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
        const payload = await catalogService.listMovies(query);
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    getMovieById: async (req, res, next) => {
      try {
        const movieId = parseUuidParam(req.params.movieId, 'movieId');
        const payload = await catalogService.getMovieById(movieId);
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
  };
}
