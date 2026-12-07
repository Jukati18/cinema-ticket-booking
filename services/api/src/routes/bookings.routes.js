import { Router } from 'express';
import { createBookingsController } from '../controllers/bookings.controller.js';

export function createBookingsRouter(bookingsService, authService) {
  const router = Router();
  const controller = createBookingsController(bookingsService, authService);

  router.post('/bookings', controller.createBooking);
  router.get('/bookings/:bookingId', controller.getBookingById);
  router.post('/bookings/:bookingId/payments', controller.initiatePayment);
  router.post('/internal/webhooks/payments', controller.handlePaymentWebhook);

  return router;
}
