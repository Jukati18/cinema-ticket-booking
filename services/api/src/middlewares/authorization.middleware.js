import { ApiError } from '../utils/api-error.js';

function requireAuthentication(req) {
  if (!req.auth) throw new ApiError(401, 'UNAUTHENTICATED', 'Authentication is required');
  return req.auth;
}

export function authorize(...roles) {
  const allowedRoles = new Set(roles);
  return function authorizationMiddleware(req, _res, next) {
    try {
      const auth = requireAuthentication(req);
      if (!allowedRoles.has(auth.role)) throw new ApiError(403, 'FORBIDDEN', 'This action is not permitted');
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function scopeToCinema(resolveCinemaId) {
  return async function cinemaScopeMiddleware(req, _res, next) {
    try {
      const auth = requireAuthentication(req);
      if (auth.role === 'admin') return next();
      if (!['staff', 'manager'].includes(auth.role)) {
        throw new ApiError(403, 'FORBIDDEN', 'Cinema-scoped access is not permitted');
      }

      const resourceCinemaId = await resolveCinemaId(req);
      if (!resourceCinemaId || !auth.cinemaId || resourceCinemaId !== auth.cinemaId) {
        throw new ApiError(404, 'NOT_FOUND', 'Requested resource was not found');
      }
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

export function requireOwnership(resolveOwnerId) {
  return async function ownershipMiddleware(req, _res, next) {
    try {
      const auth = requireAuthentication(req);
      const resourceOwnerId = await resolveOwnerId(req);
      if (!resourceOwnerId || resourceOwnerId !== auth.userId) {
        throw new ApiError(404, 'NOT_FOUND', 'Requested resource was not found');
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
