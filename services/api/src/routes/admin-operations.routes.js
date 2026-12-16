import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middlewares/authentication.middleware.js';
import { authorize, scopeToCinema } from '../middlewares/authorization.middleware.js';
import { parseVietnamCalendarDate } from '../schemas/showtimes.schema.js';
import { buildRevenueReport } from '../services/revenue-report.js';
import { ApiError } from '../utils/api-error.js';
import { assertKnownQueryKeys, buildPaginationMeta, parseBody, parsePagination, parseUuidParam } from '../utils/query.js';

const userUpdateSchema = z.strictObject({
  role: z.enum(['customer', 'staff', 'manager', 'admin']).optional(),
  cinemaId: z.uuid().transform((id) => id.toLowerCase()).nullable().optional(),
  status: z.enum(['active', 'locked']).optional(),
}).refine((changes) => Object.keys(changes).length > 0, 'Provide at least one user field');

function protectedResponse(_req, res, next) {
  res.set('Cache-Control', 'no-store');
  next();
}

function parseRevenueFilters(req, _res, next) {
  const { query } = req;
  assertKnownQueryKeys(query, ['fromDate', 'toDate', 'cinemaId', 'movieId']);
  const start = query.fromDate === undefined ? undefined : parseVietnamCalendarDate(query.fromDate, 'fromDate').startUtc;
  const end = query.toDate === undefined ? undefined : parseVietnamCalendarDate(query.toDate, 'toDate').endUtc;
  if (start && end && start >= end) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'fromDate cannot be after toDate');
  }
  const cinemaId = query.cinemaId === undefined
    ? (req.auth.role === 'manager' ? req.auth.cinemaId : undefined)
    : parseUuidParam(query.cinemaId, 'cinemaId').toLowerCase();
  const movieId = query.movieId === undefined ? undefined : parseUuidParam(query.movieId, 'movieId');
  req.revenueFilters = { start, end, cinemaId, movieId };
  next();
}

export function createAdminOperationsRouter({ users, operations, showtimesService, authService }) {
  const router = Router();
  const authentication = authenticate(authService);
  const adminOnly = [protectedResponse, authentication, authorize('admin')];

  router.get('/users', ...adminOnly, async (req, res) => {
    assertKnownQueryKeys(req.query, ['page', 'pageSize']);
    const pagination = parsePagination(req.query);
    const { users: data, totalItems } = await users.list(pagination);
    res.json({ data, meta: buildPaginationMeta(pagination.page, pagination.pageSize, totalItems) });
  });

  router.patch('/users/:userId', ...adminOnly, async (req, res) => {
    const userId = parseUuidParam(req.params.userId, 'userId').toLowerCase();
    const changes = parseBody(userUpdateSchema, req.body);
    res.json({ data: await users.update(req.auth.userId, userId, changes) });
  });

  router.get('/showtimes/:showtimeId/audience',
    protectedResponse, authentication, authorize('staff', 'manager', 'admin'),
    async (req, _res, next) => {
      const showtimeId = parseUuidParam(req.params.showtimeId, 'showtimeId');
      const cinemaId = await showtimesService.resolveShowtimeCinemaId(showtimeId);
      if (!cinemaId) throw new ApiError(404, 'NOT_FOUND', 'Requested resource was not found');
      req.audienceScope = { showtimeId, cinemaId };
      next();
    },
    scopeToCinema((req) => req.audienceScope.cinemaId),
    async (req, res) => {
      const { showtimeId, cinemaId } = req.audienceScope;
      res.json({ data: { audience: await operations.audience(showtimeId, cinemaId) } });
    },
  );

  router.get('/reports/revenue',
    protectedResponse, authentication, authorize('admin', 'manager'), parseRevenueFilters,
    scopeToCinema((req) => req.revenueFilters.cinemaId),
    async (req, res) => {
      const rows = await operations.revenueRows(req.revenueFilters);
      res.json({ data: buildRevenueReport(rows) });
    },
  );

  return router;
}
