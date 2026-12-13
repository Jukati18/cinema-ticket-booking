import { ApiError } from '../utils/api-error.js';
import { safeEqual } from '../utils/crypto.js';
import { verifyServiceToken } from '../utils/service-token.js';

// Accepts either X-Api-Key or "Authorization: Bearer <Ed25519 service token>".
// With requireServiceToken (the default in production) only the service token is accepted.
export function createServiceAuth({
  apiKey,
  publicKeyPem,
  issuer,
  audience,
  requiredScope,
  requireServiceToken = process.env.NODE_ENV === 'production',
}) {
  const unauthorized = () => new ApiError(401, 'INVALID_API_KEY', 'Invalid or missing service credential');
  return async (req, _res, next) => {
    try {
      // X-Api-Key is ignored entirely when a service token is required.
      const provided = requireServiceToken ? undefined : req.get('x-api-key');
      if (provided !== undefined) {
        if (!safeEqual(provided, apiKey)) throw unauthorized();
        return next();
      }
      const bearer = /^Bearer (.+)$/.exec(req.get('authorization') ?? '');
      if (bearer && publicKeyPem) {
        req.service = await verifyServiceToken(bearer[1], { publicKeyPem, issuer, audience, requiredScope });
        return next();
      }
      throw unauthorized();
    } catch (error) {
      return next(error);
    }
  };
}
