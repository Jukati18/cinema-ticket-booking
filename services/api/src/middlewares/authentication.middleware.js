import { ApiError } from '../utils/api-error.js';

export function authenticate(authService) {
  return async function authenticationMiddleware(req, _res, next) {
    try {
      const authorization = req.get('authorization') ?? '';
      const match = authorization.match(/^Bearer ([^\s]+)$/);
      if (!match) throw new ApiError(401, 'UNAUTHENTICATED', 'A Bearer access token is required');
      req.auth = await authService.authenticateAccessToken(match[1]);
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function authenticateOptional(authService) {
  return async function optionalAuthenticationMiddleware(req, _res, next) {
    try {
      const authorization = req.get('authorization') ?? '';
      if (!authorization) return next();
      const match = authorization.match(/^Bearer ([^\s]+)$/);
      if (!match) throw new ApiError(401, 'UNAUTHENTICATED', 'A Bearer access token is required');
      req.auth = await authService.authenticateAccessToken(match[1]);
      return next();
    } catch (error) {
      return next(error);
    }
  };
}
