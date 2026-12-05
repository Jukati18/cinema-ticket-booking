import { Router } from 'express';
import { createProfileController } from '../controllers/profile.controller.js';
import { authenticate } from '../middlewares/authentication.middleware.js';

export function createProfileRouter(authService) {
  const router = Router();
  const controller = createProfileController(authService);
  router.use(authenticate(authService));
  router.get('/', controller.getProfile);
  router.patch('/', controller.updateProfile);
  return router;
}
