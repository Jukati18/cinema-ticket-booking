import { Router } from 'express';
import { createPricingController } from '../controllers/pricing.controller.js';
import { authenticate, authenticateOptional } from '../middlewares/authentication.middleware.js';
import { authorize } from '../middlewares/authorization.middleware.js';

export function createPricingRouter(pricingService, authService) {
  const router = Router();
  const controller = createPricingController(pricingService);
  const optionalAuth = authenticateOptional(authService);
  const requireAdmin = [authenticate(authService), authorize('admin')];

  router.get('/combos', optionalAuth, controller.listCombos);
  router.get('/combos/:comboId', optionalAuth, controller.getComboById);
  router.post('/combos', ...requireAdmin, controller.createCombo);
  router.patch('/combos/:comboId', ...requireAdmin, controller.updateCombo);
  router.delete('/combos/:comboId', ...requireAdmin, controller.deleteCombo);

  router.get('/ticket-prices', controller.listTicketPrices);
  router.put('/ticket-prices', ...requireAdmin, controller.upsertTicketPrices);
  router.patch('/ticket-prices/:priceId', ...requireAdmin, controller.updateTicketPrice);

  return router;
}
