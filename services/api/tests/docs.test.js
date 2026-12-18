import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

describe('API documentation (/docs)', () => {
  const app = createApp();

  it('serves Swagger UI over plain HTTP without upgrade-insecure-requests', async () => {
    const response = await request(app).get('/docs/');
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.text).toContain('swagger-ui');
    expect(response.headers['content-security-policy']).not.toContain('upgrade-insecure-requests');
  });

  it('serves the OpenAPI document with the authentication endpoints', async () => {
    const response = await request(app).get('/docs/openapi.json');
    expect(response.status).toBe(200);
    expect(response.body.openapi).toBe('3.1.0');
    expect(Object.keys(response.body.paths)).toEqual(
      expect.arrayContaining(['/auth/login', '/auth/refresh', '/bookings/{bookingId}/payments', '/tickets/check-in']),
    );
  });

  it('documents the catalog, screen, booking, admin and share page paths', async () => {
    const response = await request(app).get('/docs/openapi.json');
    expect(response.status).toBe(200);
    expect(Object.keys(response.body.paths)).toEqual(
      expect.arrayContaining([
        '/genres',
        '/genres/{genreId}',
        '/screens/{screenId}/seats',
        '/bookings',
        '/users',
        '/showtimes/{showtimeId}/audience',
        '/reports/revenue',
        '/tickets/check-in',
        '/share/movies/{movieId}',
      ]),
    );
  });

  it.each([
    ['/bookings', ['get', 'post']],
    ['/genres', ['get', 'post']],
    ['/genres/{genreId}', ['get', 'patch', 'delete']],
    ['/screens/{screenId}/seats', ['put']],
    ['/share/movies/{movieId}', ['get']],
  ])('declares the expected HTTP methods on %s', async (path, methods) => {
    const response = await request(app).get('/docs/openapi.json');
    expect(response.status).toBe(200);
    expect(Object.keys(response.body.paths[path])).toEqual(expect.arrayContaining(methods));
  });
});