import { Router } from 'express';
import { createBookingsController } from '../controllers/bookings.controller.js';
import { authenticate } from '../middlewares/authentication.middleware.js';
import { authorize, scopeToCinema } from '../middlewares/authorization.middleware.js';
import { lookupRateLimit } from '../middlewares/rate-limit.middleware.js';
import { parseListBookingsQuery } from '../schemas/bookings.schema.js';

export function createBookingsRouter(bookingsService, authService, options = {}) {
  const router = Router();
  const controller = createBookingsController(bookingsService, authService);
  const applyLookupLimit = options.lookupLimiter ?? lookupRateLimit();
  const requireAdminOrManager = [authenticate(authService), authorize('admin', 'manager')];
  const scopeBookingCinema = scopeToCinema(async (req) => {
    const query = parseListBookingsQuery(req.query);
    if (query.cinemaId) return query.cinemaId;
    if (query.showtimeId) return bookingsService.resolveShowtimeCinemaId(query.showtimeId);
    return req.auth.cinemaId;
  });

  router.get('/bookings', ...requireAdminOrManager, scopeBookingCinema, controller.listBookings);
  router.post('/bookings', controller.createBooking);
  router.post('/bookings/lookup', applyLookupLimit, controller.lookupBooking);
  router.post('/bookings/cancellation', controller.cancelGuestBooking);
  router.post('/bookings/:bookingId/cancellation', authenticate(authService), controller.cancelCustomerBooking);
  router.get('/bookings/:bookingId', controller.getBookingById);
  router.post('/bookings/:bookingId/payments', controller.initiatePayment);
  router.post('/internal/webhooks/payments', controller.handlePaymentWebhook);

  return router;
}
