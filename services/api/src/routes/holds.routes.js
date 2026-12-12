import { Router } from 'express';
import { createHoldsController } from '../controllers/holds.controller.js';
import { holdRateLimit } from '../middlewares/rate-limit.middleware.js';

export function createHoldsRouter(holdsService, authService, options = {}) {
  const router = Router();
  const controller = createHoldsController(holdsService, authService);
  const applyHoldLimit = options.holdLimiter ?? holdRateLimit();

  router.get('/showtimes/:showtimeId/seats', controller.getShowtimeSeats);
  router.post('/showtimes/:showtimeId/holds', applyHoldLimit, controller.createSeatHold);
  router.get('/holds/:holdId', controller.getSeatHold);
  router.put('/holds/:holdId', controller.updateSeatHold);
  router.delete('/holds/:holdId', controller.releaseSeatHold);

  return router;
}
