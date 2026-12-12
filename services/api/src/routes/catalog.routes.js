import { Router } from 'express';
import { createCatalogController } from '../controllers/catalog.controller.js';
import { authenticate, authenticateOptional } from '../middlewares/authentication.middleware.js';
import { authorize } from '../middlewares/authorization.middleware.js';

export function createCatalogRouter(catalogService, authService) {
  const router = Router();
  const controller = createCatalogController(catalogService);
  const optionalAuth = authenticateOptional(authService);
  const requireAdmin = [authenticate(authService), authorize('admin')];

  router.get('/cinemas', optionalAuth, controller.listCinemas);
  router.get('/cinemas/:cinemaId', optionalAuth, controller.getCinemaById);
  router.post('/cinemas', ...requireAdmin, controller.createCinema);
  router.patch('/cinemas/:cinemaId', ...requireAdmin, controller.updateCinema);
  router.delete('/cinemas/:cinemaId', ...requireAdmin, controller.deleteCinema);

  router.get('/movies', optionalAuth, controller.listMovies);
  router.get('/movies/:movieId', optionalAuth, controller.getMovieById);
  router.post('/movies', ...requireAdmin, controller.createMovie);
  router.patch('/movies/:movieId', ...requireAdmin, controller.updateMovie);
  router.delete('/movies/:movieId', ...requireAdmin, controller.deleteMovie);

  router.get('/genres', controller.listGenres);
  router.get('/genres/:genreId', controller.getGenreById);
  router.post('/genres', ...requireAdmin, controller.createGenre);
  router.patch('/genres/:genreId', ...requireAdmin, controller.updateGenre);
  router.delete('/genres/:genreId', ...requireAdmin, controller.deleteGenre);

  return router;
}
