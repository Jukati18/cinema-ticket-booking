import { Router } from 'express';
import { createScreensController } from '../controllers/screens.controller.js';
import { authenticate, authenticateOptional } from '../middlewares/authentication.middleware.js';
import { authorize, scopeToCinema } from '../middlewares/authorization.middleware.js';
import { ensureValidScreenParam } from '../schemas/screens.schema.js';

export function createScreensRouter(screensService, authService) {
  const router = Router();
  const controller = createScreensController(screensService);
  const optionalAuth = authenticateOptional(authService);
  const requireStaffManagerOrAdmin = [authenticate(authService), authorize('admin', 'manager')];
  const scopeScreenCinema = scopeToCinema(async (req) => {
    const screenId = ensureValidScreenParam(req.params.screenId);
    return screensService.resolveScreenCinemaId(screenId);
  });

  router.get('/screens', optionalAuth, controller.listScreens);
  router.get('/screens/:screenId', optionalAuth, controller.getScreenById);
  router.post('/screens', ...requireStaffManagerOrAdmin, controller.createScreen);
  router.patch('/screens/:screenId', ...requireStaffManagerOrAdmin, scopeScreenCinema, controller.updateScreen);
  router.put('/screens/:screenId/seats', ...requireStaffManagerOrAdmin, scopeScreenCinema, controller.updateScreenSeats);
  router.delete('/screens/:screenId', ...requireStaffManagerOrAdmin, scopeScreenCinema, controller.deleteScreen);

  return router;
}
