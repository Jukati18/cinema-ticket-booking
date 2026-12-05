import { Router } from 'express';
import { createScreensController } from '../controllers/screens.controller.js';
import { authenticate } from '../middlewares/authentication.middleware.js';
import { authorize, scopeToCinema } from '../middlewares/authorization.middleware.js';
import { ensureValidScreenParam } from '../schemas/screens.schema.js';

export function createScreensRouter(screensService, authService) {
  const router = Router();
  const controller = createScreensController(screensService);
  const requireStaffManagerOrAdmin = [authenticate(authService), authorize('admin', 'manager')];
  const scopeScreenCinema = scopeToCinema(async (req) => {
    const screenId = ensureValidScreenParam(req.params.screenId);
    return screensService.resolveScreenCinemaId(screenId);
  });

  router.get('/screens', controller.listScreens);
  router.get('/screens/:screenId', controller.getScreenById);
  router.post('/screens', ...requireStaffManagerOrAdmin, controller.createScreen);
  router.patch('/screens/:screenId', ...requireStaffManagerOrAdmin, scopeScreenCinema, controller.updateScreen);
  router.delete('/screens/:screenId', ...requireStaffManagerOrAdmin, scopeScreenCinema, controller.deleteScreen);

  return router;
}
