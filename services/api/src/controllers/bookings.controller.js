import {
  createPaymentSchema,
  guestBookingCredentialSchema,
  parseCreateBookingBody,
  parseIdempotencyKeyHeader,
  parseListBookingsQuery,
  paymentWebhookSchema,
} from '../schemas/bookings.schema.js';
import { hashBookingToken } from '../services/holds.service.js';
import { ApiError } from '../utils/api-error.js';
import { parseBody, parseUuidParam } from '../utils/query.js';

async function resolveBookingCaller(req, authService) {
  const authorization = req.get('authorization') ?? '';
  if (authorization) {
    const match = authorization.match(/^Bearer ([^\s]+)$/);
    if (!match) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'A valid Bearer access token is required');
    }
    const auth = await authService.authenticateAccessToken(match[1]);
    return { userId: auth.userId, role: auth.role };
  }

  const bookingToken = req.get('x-booking-token')?.trim() ?? '';
  if (bookingToken) {
    return { tokenHash: hashBookingToken(bookingToken) };
  }

  throw new ApiError(401, 'UNAUTHENTICATED', 'Missing X-Booking-Token or Authorization header');
}

export function createBookingsController(bookingsService, authService) {
  return {
    createBooking: async (req, res, next) => {
      try {
        const caller = await resolveBookingCaller(req, authService);
        const idempotencyKey = parseIdempotencyKeyHeader(req);
        const body = parseCreateBookingBody(req.body);
        const result = await bookingsService.createBooking(body, idempotencyKey, caller);
        if (result.status === 201 && result.body?.data?.id) {
          res.location(`/api/v1/bookings/${result.body.data.id}`);
        }
        res.status(result.status).json(result.body);
      } catch (error) {
        next(error);
      }
    },

    getBookingById: async (req, res, next) => {
      try {
        const caller = await resolveBookingCaller(req, authService);
        const bookingId = parseUuidParam(req.params.bookingId, 'bookingId');
        const payload = await bookingsService.getBookingById(bookingId, caller);
        res.setHeader('Cache-Control', 'no-store');
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    initiatePayment: async (req, res, next) => {
      try {
        const caller = await resolveBookingCaller(req, authService);
        const bookingId = parseUuidParam(req.params.bookingId, 'bookingId');
        const idempotencyKey = parseIdempotencyKeyHeader(req);
        const body = parseBody(createPaymentSchema, req.body);
        const demoScenario = req.get('x-demo-scenario')?.trim();
        const result = await bookingsService.initiatePayment(bookingId, body, idempotencyKey, caller, {
          demoScenario,
          requestId: req.id,
        });
        res.status(result.status).json(result.body);
      } catch (error) {
        next(error);
      }
    },

    handlePaymentWebhook: async (req, res, next) => {
      try {
        // Authenticate the sender first so unauthenticated callers never reach body validation.
        // Use the exact bytes that were signed; never re-serialize req.body.
        bookingsService.verifyWebhook({
          timestamp: req.get('x-webhook-timestamp'),
          signature: req.get('x-webhook-signature'),
          rawBody: req.rawBody ?? '',
        });
        const payload = parseBody(paymentWebhookSchema, req.body);
        // requestId travels inside the payload object so the service signature stays the same.
        const ack = await bookingsService.handlePaymentWebhook({ payload: { ...payload, requestId: req.id } });
        res.json(ack);
      } catch (error) {
        next(error);
      }
    },

    lookupBooking: async (req, res, next) => {
      try {
        const body = parseBody(guestBookingCredentialSchema, req.body);
        const payload = await bookingsService.lookupBooking(body);
        res.setHeader('Cache-Control', 'no-store');
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    cancelGuestBooking: async (req, res, next) => {
      try {
        const idempotencyKey = parseIdempotencyKeyHeader(req);
        const body = parseBody(guestBookingCredentialSchema, req.body);
        const result = await bookingsService.cancelGuestBooking(body, idempotencyKey, { requestId: req.id });
        res.setHeader('Cache-Control', 'no-store');
        res.status(result.status).json(result.body);
      } catch (error) {
        next(error);
      }
    },

    cancelCustomerBooking: async (req, res, next) => {
      try {
        const bookingId = parseUuidParam(req.params.bookingId, 'bookingId');
        const idempotencyKey = parseIdempotencyKeyHeader(req);
        const result = await bookingsService.cancelCustomerBooking(bookingId, req.auth.userId, idempotencyKey, {
          requestId: req.id,
        });
        res.setHeader('Cache-Control', 'no-store');
        res.status(result.status).json(result.body);
      } catch (error) {
        next(error);
      }
    },

    listBookings: async (req, res, next) => {
      try {
        const query = parseListBookingsQuery(req.query);
        const effectiveCinemaId = req.auth.role === 'manager' ? req.auth.cinemaId : query.cinemaId;
        const payload = await bookingsService.listBookings({
          ...query,
          cinemaId: effectiveCinemaId,
        });
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },
  };
}
