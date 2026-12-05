import {
  createShowtimeSchema,
  parseListShowtimesQuery,
  updateShowtimeSchema,
} from '../schemas/showtimes.schema.js';
import { parseBody, parseUuidParam } from '../utils/query.js';

export function createShowtimesController(showtimesService) {
  return {
    listShowtimes: async (req, res, next) => {
      try {
        const query = parseListShowtimesQuery(req.query);
        const payload = await showtimesService.listShowtimes(query);
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    getShowtimeById: async (req, res, next) => {
      try {
        const showtimeId = parseUuidParam(req.params.showtimeId, 'showtimeId');
        const payload = await showtimesService.getShowtimeById(showtimeId);
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    createShowtime: async (req, res, next) => {
      try {
        const body = parseBody(createShowtimeSchema, req.body);
        const payload = await showtimesService.createShowtime(body, req.auth);
        res.location(`/api/v1/showtimes/${payload.data.id}`).status(201).json(payload);
      } catch (error) {
        next(error);
      }
    },

    updateShowtime: async (req, res, next) => {
      try {
        const showtimeId = parseUuidParam(req.params.showtimeId, 'showtimeId');
        const body = parseBody(updateShowtimeSchema, req.body);
        const payload = await showtimesService.updateShowtime(showtimeId, body);
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    deleteShowtime: async (req, res, next) => {
      try {
        const showtimeId = parseUuidParam(req.params.showtimeId, 'showtimeId');
        await showtimesService.deleteShowtime(showtimeId);
        res.status(204).end();
      } catch (error) {
        next(error);
      }
    },
  };
}
