import { Router } from 'express';
import helmet from 'helmet';
import { env } from '../config/env.js';
import { parseListShowtimesQuery } from '../schemas/showtimes.schema.js';
import { ApiError } from '../utils/api-error.js';
import { parseUuidParam } from '../utils/query.js';

const SITE_NAME = 'Cinema Ticket Booking';
const TIME_ZONE = 'Asia/Ho_Chi_Minh';
const MAX_SHOWTIMES = 5;
const MAX_DESCRIPTION_LENGTH = 200;

const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const dateTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const currencyFormatter = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });

/** Escapes the five HTML-significant characters. Must wrap every dynamic value placed in HTML. */
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

/**
 * Turns a stored poster URL into an absolute URL.
 * Accepts only `/path` (not `//host`), `http://` and `https://`; anything else returns null.
 * Relative paths resolve against the web app origin because poster files live in `apps/web/public`.
 */
export function resolvePosterUrl(posterUrl, webBaseUrl) {
  if (typeof posterUrl !== 'string') return null;
  const value = posterUrl.trim();
  if (value.startsWith('/')) {
    if (value.startsWith('//') || value.startsWith('/\\')) return null;
    return `${webBaseUrl}${value}`;
  }
  if (/^https?:\/\//i.test(value)) {
    try {
      return new URL(value).href;
    } catch {
      return null;
    }
  }
  return null;
}

function truncate(text, maxLength) {
  const normalized = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
}

function genreNames(genres) {
  return (genres ?? [])
    .map((genre) => (typeof genre === 'string' ? genre : genre?.name))
    .filter(Boolean);
}

function renderShowtime(showtime) {
  const when = dateTimeFormatter.format(new Date(showtime.startTime));
  const price = currencyFormatter.format(showtime.priceFromAmount);
  return `<li>
          <strong>${escapeHtml(when)}</strong>
          <span>${escapeHtml(showtime.cinema?.name)} · ${escapeHtml(showtime.format)}</span>
          <span class="muted">Từ ${escapeHtml(price)} · Còn ${escapeHtml(showtime.availableSeats)} ghế</span>
        </li>`;
}

const PAGE_STYLES = `
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; background: #f4f4f5; color: #18181b; line-height: 1.5; }
    main { max-width: 720px; margin: 0 auto; padding: 24px 16px 48px; }
    .card { background: #fff; border-radius: 12px; padding: 20px; display: flex; gap: 20px; flex-wrap: wrap; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12); }
    .poster { width: 200px; max-width: 100%; height: auto; border-radius: 8px; flex: none; }
    .info { flex: 1 1 260px; min-width: 0; }
    h1 { margin: 0 0 8px; font-size: 1.6rem; line-height: 1.25; }
    h2 { margin: 24px 0 8px; font-size: 1.1rem; }
    .muted { color: #52525b; font-size: 0.9rem; }
    .cta { display: inline-block; margin-top: 16px; padding: 12px 24px; background: #dc2626; color: #fff; border-radius: 8px; font-weight: 600; text-decoration: none; }
    .cta:focus-visible { outline: 3px solid #18181b; outline-offset: 2px; }
    ul { list-style: none; margin: 0; padding: 0; }
    li { display: flex; flex-direction: column; padding: 10px 0; border-top: 1px solid #e4e4e7; }
    footer { margin-top: 24px; text-align: center; }`;

function renderMoviePage({ movie, showtimes, webBaseUrl, shareUrl }) {
  const title = movie.title;
  const genres = genreNames(movie.genres);
  const metaLine = [
    `${movie.durationMinutes} phút`,
    movie.ageClassification,
    genres.join(', '),
  ].filter(Boolean).join(' · ');
  const description = truncate(movie.synopsis, MAX_DESCRIPTION_LENGTH)
    || `Đặt vé xem phim ${title} tại ${SITE_NAME}.`;
  const posterUrl = resolvePosterUrl(movie.posterUrl, webBaseUrl);
  const movieUrl = `${webBaseUrl}/movies/${encodeURIComponent(movie.id)}`;

  const imageMeta = posterUrl
    ? `
  <meta property="og:image" content="${escapeHtml(posterUrl)}">
  <meta name="twitter:image" content="${escapeHtml(posterUrl)}">`
    : '';
  const posterImg = posterUrl
    ? `<img class="poster" src="${escapeHtml(posterUrl)}" alt="${escapeHtml(`Poster phim ${title}`)}" width="200" height="300">`
    : '';
  const showtimeSection = showtimes.length > 0
    ? `<ul>
        ${showtimes.map(renderShowtime).join('\n        ')}
      </ul>`
    : '<p class="muted">Hiện chưa có suất chiếu đang mở bán.</p>';

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)} | ${escapeHtml(SITE_NAME)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <meta property="og:type" content="video.movie">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${escapeHtml(shareUrl)}">
  <meta property="og:site_name" content="${escapeHtml(SITE_NAME)}">
  <meta name="twitter:card" content="${posterUrl ? 'summary_large_image' : 'summary'}">
  <meta name="twitter:title" content="${escapeHtml(title)}">
  <meta name="twitter:description" content="${escapeHtml(description)}">${imageMeta}
  <style>${PAGE_STYLES}
  </style>
</head>
<body>
  <main>
    <article class="card">
      ${posterImg}
      <div class="info">
        <h1>${escapeHtml(title)}</h1>
        <p class="muted">${escapeHtml(metaLine)}</p>
        <p>${escapeHtml(movie.synopsis)}</p>
        <a class="cta" href="${escapeHtml(movieUrl)}">Đặt vé ngay</a>
      </div>
    </article>
    <section>
      <h2>Suất chiếu sắp tới</h2>
      ${showtimeSection}
    </section>
    <footer class="muted">${escapeHtml(SITE_NAME)}</footer>
  </main>
</body>
</html>`;
}

function renderErrorPage({ heading, message, webBaseUrl }) {
  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>${escapeHtml(heading)} | ${escapeHtml(SITE_NAME)}</title>
  <style>${PAGE_STYLES}
  </style>
</head>
<body>
  <main>
    <article class="card">
      <div class="info">
        <h1>${escapeHtml(heading)}</h1>
        <p>${escapeHtml(message)}</p>
        <a class="cta" href="${escapeHtml(`${webBaseUrl}/`)}">Về trang chủ</a>
      </div>
    </article>
  </main>
</body>
</html>`;
}

function sendHtml(res, status, html) {
  res.status(status).type('html').send(html);
}

/**
 * Server-rendered share pages (OpenGraph / Twitter Card) for social crawlers and link previews.
 * Mounted at `/share`; the interactive app stays a client-side SPA.
 */
export function createShareRouter({ catalogService, showtimesService, publicWebUrl = env.PUBLIC_WEB_URL }) {
  if (!publicWebUrl) {
    throw new Error('PUBLIC_WEB_URL (or AUTH_ALLOWED_ORIGINS) must be configured for share pages');
  }
  const webBaseUrl = String(publicWebUrl).replace(/\/+$/, '');
  const router = Router();

  // Same relaxation as docs.routes.js: no upgrade-insecure-requests over plain HTTP;
  // inline CSS only (no JS) and remote poster images are allowed.
  router.use(
    helmet.contentSecurityPolicy({
      directives: {
        'upgrade-insecure-requests': null,
        'style-src': ["'self'", "'unsafe-inline'"],
        'img-src': ["'self'", 'http:', 'https:', 'data:'],
      },
    }),
  );

  router.get('/movies/:movieId', async (req, res) => {
    try {
      const movieId = parseUuidParam(req.params.movieId, 'movieId');
      const { data: movie } = await catalogService.getMovieById(movieId);
      const { data: showtimes } = await showtimesService.listShowtimes(
        parseListShowtimesQuery({
          movieId,
          status: 'on_sale',
          page: '1',
          pageSize: String(MAX_SHOWTIMES),
        }),
      );
      const shareUrl = `${req.protocol}://${req.get('host')}${req.baseUrl}${req.path}`;
      sendHtml(res, 200, renderMoviePage({ movie, showtimes, webBaseUrl, shareUrl }));
    } catch (error) {
      if (error instanceof ApiError && error.status === 400) {
        sendHtml(res, 400, renderErrorPage({
          heading: 'Liên kết không hợp lệ',
          message: 'Mã phim trong liên kết không đúng định dạng.',
          webBaseUrl,
        }));
        return;
      }
      if (error instanceof ApiError && error.status === 404) {
        sendHtml(res, 404, renderErrorPage({
          heading: 'Không tìm thấy phim',
          message: 'Phim này không tồn tại hoặc hiện không còn được chiếu.',
          webBaseUrl,
        }));
        return;
      }
      throw error;
    }
  });

  return router;
}
