import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { parse } from 'yaml';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
// Repo layout: <root>/docs/api/*.yaml and <root>/services/api/src/routes/*.js.
// The Dockerfile copies docs/api to /app/docs/api so the same relative path works in the image.
export const OPENAPI_PATH = path.resolve(currentDir, '../../../../docs/api/openapi-guest-booking-v1.yaml');

export function createDocsRouter({ specPath = OPENAPI_PATH } = {}) {
  const document = parse(fs.readFileSync(specPath, 'utf8'));
  const router = Router();

  // Helmet's default `upgrade-insecure-requests` breaks Swagger UI assets over plain HTTP (local Docker, Safari).
  router.use(helmet.contentSecurityPolicy({ directives: { 'upgrade-insecure-requests': null } }));
  router.get('/openapi.json', (_req, res) => res.json(document));
  router.use(
    '/',
    swaggerUi.serve,
    swaggerUi.setup(document, {
      customSiteTitle: 'Cinema Ticket Booking API',
      swaggerOptions: { validatorUrl: null, persistAuthorization: false },
    }),
  );
  return router;
}