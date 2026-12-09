import { Router } from 'express';
import { createNotificationController } from '../controllers/notification.controller.js';
import { requireApiKey } from '../middlewares/api-key.middleware.js';

export function createNotificationRouter({ notificationService, apiKey }) {
  const router = Router();
  const controller = createNotificationController(notificationService);
  router.post('/booking-confirmation', requireApiKey(apiKey), controller.sendBookingConfirmation);
  router.post('/email-verification', requireApiKey(apiKey), controller.sendEmailVerification);
  return router;
}
