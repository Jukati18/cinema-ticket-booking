import { Router } from 'express';
import { createPaymentController } from '../controllers/payment.controller.js';
import { createServiceAuth } from '../middlewares/service-auth.js';

export function createInternalRouter({ paymentService, authConfig }) {
  const router = Router();
  const controller = createPaymentController(paymentService);
  router.use(createServiceAuth({ ...authConfig, requiredScope: 'payments:write' }));
  router.post('/payments', controller.createPayment);
  router.post('/refunds', controller.createRefund);
  return router;
}