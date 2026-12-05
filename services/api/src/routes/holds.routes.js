import { Router } from 'express';
import { createHoldsController } from '../controllers/holds.controller.js';

export function createHoldsRouter(holdsService, authService) {
  const router = Router();
  const controller = createHoldsController(holdsService, authService);

  router.get('/showtimes/:showtimeId/seats', controller.getShowtimeSeats);
  router.post('/showtimes/:showtimeId/holds', controller.createSeatHold);
  router.get('/holds/:holdId', controller.getSeatHold);
  router.put('/holds/:holdId', controller.updateSeatHold);
  router.delete('/holds/:holdId', controller.releaseSeatHold);

  return router;
}
