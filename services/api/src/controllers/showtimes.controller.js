import { parseListShowtimesQuery } from '../schemas/showtimes.schema.js';
import { parseUuidParam } from '../utils/query.js';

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
  };
}
