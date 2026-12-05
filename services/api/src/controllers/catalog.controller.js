import { parseListCinemasQuery, parseListMoviesQuery } from '../schemas/catalog.schema.js';
import { parseUuidParam } from '../utils/query.js';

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
  };
}
