import { Router } from 'express';
import { authenticate } from '../middlewares/authentication.middleware.js';
import { authorize, scopeToCinema } from '../middlewares/authorization.middleware.js';
import { checkInRateLimit } from '../middlewares/rate-limit.middleware.js';
import { parseCheckInBody } from '../schemas/check-in.schema.js';
import { ApiError } from '../utils/api-error.js';

export function createCheckInRouter(checkInService, authService) {
  const router = Router();

  router.post(
    '/tickets/check-in',
    authenticate(authService),
    authorize('staff', 'manager'),
    checkInRateLimit(),
    scopeToCinema(async (req) => {
      const { qrToken } = parseCheckInBody(req.body);
      req.ticketScope = await checkInService.findTicketScope(qrToken);
      return req.ticketScope?.cinemaId;
    }),
    async (req, res) => {
      const data = await checkInService.checkIn(req.ticketScope, req.body.qrToken, req.auth);
      res.json({ data });
    },
    (error, req, _res, next) => {
      if (error instanceof ApiError) return next(error);
      // Database errors can include query bindings. Keep the QR out of error logs.
      req.log.error('Ticket check-in failed unexpectedly');
      return next(new ApiError(500, 'INTERNAL_ERROR', 'Internal server error'));
    },
  );

  return router;
}
