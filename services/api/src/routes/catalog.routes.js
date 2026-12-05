import { Router } from 'express';
import { createCatalogController } from '../controllers/catalog.controller.js';
import { authenticate } from '../middlewares/authentication.middleware.js';
import { authorize } from '../middlewares/authorization.middleware.js';

export function createCatalogRouter(catalogService, authService) {
  const router = Router();
  const controller = createCatalogController(catalogService);
  const requireAdmin = [authenticate(authService), authorize('admin')];

  router.get('/cinemas', controller.listCinemas);
  router.get('/cinemas/:cinemaId', controller.getCinemaById);
  router.post('/cinemas', ...requireAdmin, controller.createCinema);
  router.patch('/cinemas/:cinemaId', ...requireAdmin, controller.updateCinema);
  router.delete('/cinemas/:cinemaId', ...requireAdmin, controller.deleteCinema);

  router.get('/movies', controller.listMovies);
  router.get('/movies/:movieId', controller.getMovieById);
  router.post('/movies', ...requireAdmin, controller.createMovie);
  router.patch('/movies/:movieId', ...requireAdmin, controller.updateMovie);
  router.delete('/movies/:movieId', ...requireAdmin, controller.deleteMovie);

  return router;
}
