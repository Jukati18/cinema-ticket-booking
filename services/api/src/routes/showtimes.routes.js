import { Router } from 'express';
import { createShowtimesController } from '../controllers/showtimes.controller.js';

export function createShowtimesRouter(showtimesService) {
  const router = Router();
  const controller = createShowtimesController(showtimesService);

  router.get('/showtimes', controller.listShowtimes);
  router.get('/showtimes/:showtimeId', controller.getShowtimeById);

  return router;
}
