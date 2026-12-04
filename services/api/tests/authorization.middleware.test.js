import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { authorize, requireOwnership, scopeToCinema } from '../src/middlewares/authorization.middleware.js';
import { errorBody } from '../src/utils/api-error.js';

const cinemaA = '1f2c27ad-b173-4eb3-9651-e889997e8514';
const cinemaB = '28e46e9d-047c-4d1a-8a0c-6d3470b21e0a';
const userA = '4f4d9d91-5324-4f30-a54e-a73567eb8cf7';
const userB = '10d8484d-6534-4d57-ab5e-418376c7f7d6';

function middlewareApp(auth, middleware) {
  const app = express();
  app.use((req, _res, next) => {
    req.auth = auth;
    next();
  });
  app.get('/resource', middleware, (_req, res) => res.json({ data: { allowed: true } }));
  // Express recognizes an error handler by its four-argument signature.
  // eslint-disable-next-line no-unused-vars
  app.use((error, req, res, _next) => res.status(error.status ?? 500).json(errorBody(error, req.id)));
  return app;
}

describe('authorization and IDOR middleware', () => {
  it('allows an administrator through an admin-only route', async () => {
    const response = await request(middlewareApp({ role: 'admin' }, authorize('admin'))).get('/resource');
    expect(response.status).toBe(200);
  });

  it('rejects a customer on an admin-only route with 403', async () => {
    const response = await request(middlewareApp({ role: 'customer' }, authorize('admin'))).get('/resource');
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it.each(['manager', 'staff'])('allows %s to access its assigned cinema', async (role) => {
    const middleware = scopeToCinema(async () => cinemaA);
    const response = await request(middlewareApp({ role, cinemaId: cinemaA }, middleware)).get('/resource');
    expect(response.status).toBe(200);
  });

  it('returns 404 when a manager from cinema A targets cinema B', async () => {
    const middleware = scopeToCinema(async () => cinemaB);
    const response = await request(middlewareApp({ role: 'manager', cinemaId: cinemaA }, middleware)).get('/resource');
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('returns the same 404 when a cinema-scoped resource does not exist', async () => {
    const middleware = scopeToCinema(async () => null);
    const response = await request(middlewareApp({ role: 'manager', cinemaId: cinemaA }, middleware)).get('/resource');
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('allows an admin regardless of cinema scope', async () => {
    const middleware = scopeToCinema(async () => cinemaB);
    const response = await request(middlewareApp({ role: 'admin', cinemaId: null }, middleware)).get('/resource');
    expect(response.status).toBe(200);
  });

  it('rejects a customer from a cinema-scoped route with 403', async () => {
    const middleware = scopeToCinema(async () => cinemaA);
    const response = await request(middlewareApp({ role: 'customer', cinemaId: null }, middleware)).get('/resource');
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('allows a resource owner', async () => {
    const middleware = requireOwnership(async () => userA);
    const response = await request(middlewareApp({ userId: userA }, middleware)).get('/resource');
    expect(response.status).toBe(200);
  });

  it.each([
    ['another user', userB],
    ['a missing resource', null],
  ])('returns an IDOR-safe 404 for %s', async (_label, ownerId) => {
    const middleware = requireOwnership(async () => ownerId);
    const response = await request(middlewareApp({ userId: userA }, middleware)).get('/resource');
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });
});
