import { parseSeatHoldBody, parseSeatMapQuery } from '../schemas/holds.schema.js';
import { hashBookingToken } from '../services/holds.service.js';
import { ApiError } from '../utils/api-error.js';
import { parseUuidParam } from '../utils/query.js';

async function resolveCaller(req, authService, { required = false } = {}) {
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

  if (required) {
    throw new ApiError(401, 'UNAUTHENTICATED', 'Missing X-Booking-Token or Authorization header');
  }

  return {};
}

export function createHoldsController(holdsService, authService) {
  return {
    getShowtimeSeats: async (req, res, next) => {
      try {
        const showtimeId = parseUuidParam(req.params.showtimeId, 'showtimeId');
        parseSeatMapQuery(req.query);
        const caller = await resolveCaller(req, authService, { required: false });
        const payload = await holdsService.getShowtimeSeats(showtimeId, caller);
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    createSeatHold: async (req, res, next) => {
      try {
        const showtimeId = parseUuidParam(req.params.showtimeId, 'showtimeId');
        const body = parseSeatHoldBody(req.body);
        const caller = await resolveCaller(req, authService, { required: false });
        const payload = await holdsService.createSeatHold(showtimeId, body, { ...caller, clientIp: req.ip });
        res.location(`/api/v1/holds/${payload.data.id}`).status(201).json(payload);
      } catch (error) {
        next(error);
      }
    },

    getSeatHold: async (req, res, next) => {
      try {
        const holdId = parseUuidParam(req.params.holdId, 'holdId');
        const caller = await resolveCaller(req, authService, { required: true });
        const payload = await holdsService.getSeatHold(holdId, caller);
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    updateSeatHold: async (req, res, next) => {
      try {
        const holdId = parseUuidParam(req.params.holdId, 'holdId');
        const body = parseSeatHoldBody(req.body);
        const caller = await resolveCaller(req, authService, { required: true });
        const payload = await holdsService.updateSeatHold(holdId, body, caller);
        res.json(payload);
      } catch (error) {
        next(error);
      }
    },

    releaseSeatHold: async (req, res, next) => {
      try {
        const holdId = parseUuidParam(req.params.holdId, 'holdId');
        const caller = await resolveCaller(req, authService, { required: true });
        await holdsService.releaseSeatHold(holdId, caller);
        res.status(204).end();
      } catch (error) {
        next(error);
      }
    },
  };
}
