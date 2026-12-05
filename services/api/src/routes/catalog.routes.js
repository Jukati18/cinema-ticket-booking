import { Router } from 'express';
import { createCatalogController } from '../controllers/catalog.controller.js';

export function createCatalogRouter(catalogService) {
  const router = Router();
  const controller = createCatalogController(catalogService);

  router.get('/cinemas', controller.listCinemas);
  router.get('/movies', controller.listMovies);
  router.get('/movies/:movieId', controller.getMovieById);

  return router;
}
