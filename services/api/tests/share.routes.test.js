import pino from 'pino';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { ApiError } from '../src/utils/api-error.js';

const logger = pino({ enabled: false });

function authService() {
  return {
    register: vi.fn(),
    login: vi.fn(),
    refresh: vi.fn(),
    authenticateAccessToken: vi.fn(),
    getProfile: vi.fn(),
    updateProfile: vi.fn(),
  };
}

const MOVIE_ID = '4f4d9d91-5324-4f30-a54e-a73567eb8cf7';
const WEB_URL = String(env.PUBLIC_WEB_URL).replace(/\/+$/, '');

function movieDto(overrides = {}) {
  return {
    id: MOVIE_ID,
    title: 'Dune: Part Two',
    synopsis: 'Paul Atreides unites with the Fremen.',
    durationMinutes: 166,
    posterUrl: '/posters/dune-2.jpg',
    ageClassification: 'T13',
    trailerUrl: null,
    status: 'active',
    releaseStatus: 'now_showing',
    genres: [{ id: 'g1', name: 'Sci-Fi' }],
    ...overrides,
  };
}

function showtimeDto(overrides = {}) {
  return {
    id: '0a1b2c3d-5324-4f30-a54e-a73567eb8cf7',
    movie: { id: MOVIE_ID, title: 'Dune: Part Two' },
    cinema: { id: 'c1', name: 'Cinema Quận 1' },
    auditorium: { id: 'a1', name: 'Phòng 1' },
    format: 'IMAX',
    startTime: '2026-12-20T12:30:00.000Z',
    endTime: '2026-12-20T15:16:00.000Z',
    status: 'on_sale',
    priceFromAmount: 95000,
    availableSeats: 42,
    ...overrides,
  };
}

function buildApp({ movie = movieDto(), showtimes = [showtimeDto()] } = {}) {
  const catalogService = {
    getMovieById: vi.fn().mockImplementation(async () => {
      if (movie === null) throw new ApiError(404, 'NOT_FOUND', 'Movie not found');
      return { data: movie };
    }),
  };
  const showtimesService = {
    listShowtimes: vi.fn().mockResolvedValue({
      data: showtimes,
      meta: { page: 1, pageSize: 5, totalItems: showtimes.length, totalPages: 1 },
    }),
  };
  const app = createApp({ authService: authService(), catalogService, showtimesService, logger });
  return { app, catalogService, showtimesService };
}

describe('GET /share/movies/:movieId', () => {
  it('renders a full HTML page with OpenGraph and Twitter Card tags', async () => {
    const { app, catalogService } = buildApp();
    const response = await request(app).get(`/share/movies/${MOVIE_ID}`);

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/^text\/html/);
    const html = response.text;
    expect(html).toContain('<meta property="og:type" content="video.movie">');
    expect(html).toContain('<meta property="og:title" content="Dune: Part Two">');
    expect(html).toContain('<meta property="og:description" content="Paul Atreides unites with the Fremen.">');
    expect(html).toContain(`<meta property="og:image" content="${WEB_URL}/posters/dune-2.jpg">`);
    expect(html).toMatch(new RegExp(`<meta property="og:url" content="[^"]+/share/movies/${MOVIE_ID}">`));
    expect(html).toContain('<meta property="og:site_name" content="Cinema Ticket Booking">');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
    expect(html).toContain('<meta name="twitter:title" content="Dune: Part Two">');
    expect(html).toContain('<meta name="twitter:description"');
    expect(html).toContain(`<meta name="twitter:image" content="${WEB_URL}/posters/dune-2.jpg">`);
    expect(html).toContain(`<img class="poster" src="${WEB_URL}/posters/dune-2.jpg"`);
    expect(html).toContain(`href="${WEB_URL}/movies/${MOVIE_ID}"`);
    expect(html).toContain('Cinema Quận 1');
    expect(html).toContain('95.000');
    expect(html).not.toMatch(/<script/i);

    expect(catalogService.getMovieById).toHaveBeenCalledWith(MOVIE_ID);
  });

  it('asks for at most 5 on_sale showtimes using fully parsed list params', async () => {
    const { app, showtimesService } = buildApp();
    await request(app).get(`/share/movies/${MOVIE_ID}`);

    expect(showtimesService.listShowtimes).toHaveBeenCalledTimes(1);
    expect(showtimesService.listShowtimes).toHaveBeenCalledWith(
      expect.objectContaining({
        movieId: MOVIE_ID,
        status: 'on_sale',
        page: 1,
        pageSize: 5,
        offset: 0,
        sort: [{ field: 'startTime', column: 'st.starts_at', direction: 'asc' }],
      }),
    );
  });

  it('renders showtime times in the Asia/Ho_Chi_Minh time zone', async () => {
    const { app } = buildApp();
    const response = await request(app).get(`/share/movies/${MOVIE_ID}`);

    expect(response.text).toContain('19:30');
    expect(response.text).toContain('20/12/2026');
  });

  it('shows an empty state when there are no on_sale showtimes', async () => {
    const { app } = buildApp({ showtimes: [] });
    const response = await request(app).get(`/share/movies/${MOVIE_ID}`);

    expect(response.status).toBe(200);
    expect(response.text).toContain('Hiện chưa có suất chiếu đang mở bán.');
  });

  it('escapes script tags and attribute-breaking quotes in every dynamic field', async () => {
    const { app } = buildApp({
      movie: movieDto({
        title: '<script>alert(1)</script>',
        synopsis: '" onmouseover="alert(1)',
        ageClassification: "T18' onfocus='alert(1)",
        genres: ['<b>Drama</b>'],
        posterUrl: '/posters/x.jpg" onerror="alert(1)',
      }),
      showtimes: [showtimeDto({ cinema: { id: 'c1', name: '<img src=x onerror=alert(1)>' } })],
    });
    const response = await request(app).get(`/share/movies/${MOVIE_ID}`);
    const html = response.text;

    expect(response.status).toBe(200);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('" onmouseover="alert(1)');
    expect(html).toContain('content="&quot; onmouseover=&quot;alert(1)"');
    expect(html).not.toContain('" onerror="alert(1)');
    expect(html).toContain('&quot; onerror=&quot;alert(1)');
    expect(html).not.toContain("' onfocus='alert(1)");
    expect(html).toContain('&#39; onfocus=&#39;alert(1)');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('<b>Drama</b>');
  });

  it('keeps http(s) poster URLs absolute and resolves relative ones against PUBLIC_WEB_URL', async () => {
    const { app } = buildApp({ movie: movieDto({ posterUrl: 'https://cdn.example.test/p.jpg' }) });
    const response = await request(app).get(`/share/movies/${MOVIE_ID}`);

    expect(response.text).toContain('<meta property="og:image" content="https://cdn.example.test/p.jpg">');
    expect(response.text).toContain('<img class="poster" src="https://cdn.example.test/p.jpg"');
  });

  it.each([
    ['protocol-relative', '//evil.example/p.jpg'],
    ['javascript scheme', 'javascript:alert(1)'],
    ['data scheme', 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='],
    ['bare relative path', 'posters/p.jpg'],
    ['backslash host trick', '/\\evil.example/p.jpg'],
  ])('drops an unsafe poster URL (%s) and omits image tags', async (_label, posterUrl) => {
    const { app } = buildApp({ movie: movieDto({ posterUrl }) });
    const response = await request(app).get(`/share/movies/${MOVIE_ID}`);

    expect(response.status).toBe(200);
    expect(response.text).not.toContain('og:image');
    expect(response.text).not.toContain('twitter:image');
    expect(response.text).not.toContain('<img');
    expect(response.text).toContain('<meta name="twitter:card" content="summary">');
  });

  it('relaxes the CSP for inline CSS and remote images without upgrade-insecure-requests', async () => {
    const { app } = buildApp();
    const response = await request(app).get(`/share/movies/${MOVIE_ID}`);
    const csp = response.headers['content-security-policy'];

    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).toContain("img-src 'self' http: https: data:");
    expect(csp).not.toContain('upgrade-insecure-requests');
    expect(csp).toContain("script-src 'self'");
  });

  it('returns a tidy HTML 400 page for an invalid UUID without calling services', async () => {
    const { app, catalogService, showtimesService } = buildApp();
    const response = await request(app).get('/share/movies/not-a-uuid');

    expect(response.status).toBe(400);
    expect(response.headers['content-type']).toMatch(/^text\/html/);
    expect(response.text).toContain('<!doctype html>');
    expect(response.text).toContain('Liên kết không hợp lệ');
    expect(response.text).not.toContain('not-a-uuid');
    expect(catalogService.getMovieById).not.toHaveBeenCalled();
    expect(showtimesService.listShowtimes).not.toHaveBeenCalled();
  });

  it('returns a tidy HTML 404 page when the movie does not exist', async () => {
    const { app, showtimesService } = buildApp({ movie: null });
    const response = await request(app).get(`/share/movies/${MOVIE_ID}`);

    expect(response.status).toBe(404);
    expect(response.headers['content-type']).toMatch(/^text\/html/);
    expect(response.text).toContain('Không tìm thấy phim');
    expect(response.text).not.toContain('"error"');
    expect(showtimesService.listShowtimes).not.toHaveBeenCalled();
  });
});
