import { Router } from 'express';
import { createShowtimesController } from '../controllers/showtimes.controller.js';
import { authenticate } from '../middlewares/authentication.middleware.js';
import { authorize, scopeToCinema } from '../middlewares/authorization.middleware.js';
import { parseUuidParam } from '../utils/query.js';

export function createShowtimesRouter(showtimesService, authService) {
  const router = Router();
  const controller = createShowtimesController(showtimesService);
  const requireManagerOrAdmin = [authenticate(authService), authorize('admin', 'manager')];
  const scopeShowtimeCinema = scopeToCinema(async (req) => {
    const showtimeId = parseUuidParam(req.params.showtimeId, 'showtimeId');
    return showtimesService.resolveShowtimeCinemaId(showtimeId);
  });

  router.get('/showtimes', controller.listShowtimes);
  router.get('/showtimes/:showtimeId', controller.getShowtimeById);
  router.post('/showtimes', ...requireManagerOrAdmin, controller.createShowtime);
  router.patch('/showtimes/:showtimeId', ...requireManagerOrAdmin, scopeShowtimeCinema, controller.updateShowtime);
  router.delete('/showtimes/:showtimeId', ...requireManagerOrAdmin, scopeShowtimeCinema, controller.deleteShowtime);

  return router;
}
