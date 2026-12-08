import { Router } from 'express';
import { authenticate } from '../middlewares/authentication.middleware.js';
import { authorize } from '../middlewares/authorization.middleware.js';
import { assertKnownQueryKeys, buildPaginationMeta, parsePagination } from '../utils/query.js';

export function createBookingHistoryRouter(repository, authService) {
  const router = Router();

  router.get('/me/bookings', authenticate(authService), authorize('customer'), async (req, res) => {
    assertKnownQueryKeys(req.query, ['page', 'pageSize']);
    const pagination = parsePagination(req.query);
    const { bookings, totalItems } = await repository.listForCustomer(req.auth.userId, pagination);
    res.set('Cache-Control', 'no-store').json({
      data: bookings,
      meta: buildPaginationMeta(pagination.page, pagination.pageSize, totalItems),
    });
  });

  return router;
}
