import { createHash, timingSafeEqual } from 'node:crypto';
import { ApiError } from '../utils/api-error.js';

function digest(value) {
  return createHash('sha256').update(value).digest();
}

export function requireApiKey(expectedApiKey) {
  const expectedDigest = digest(expectedApiKey);

  return function apiKeyMiddleware(req, _res, next) {
    const suppliedApiKey = req.get('x-api-key') ?? '';
    const valid = timingSafeEqual(digest(suppliedApiKey), expectedDigest);
    if (!valid) return next(new ApiError(401, 'INVALID_API_KEY', 'A valid X-Api-Key header is required'));
    return next();
  };
}
