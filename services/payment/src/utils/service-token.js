import { randomUUID } from 'node:crypto';
import { SignJWT, importPKCS8, importSPKI, jwtVerify } from 'jose';
import { ApiError } from './api-error.js';

export const SERVICE_TOKEN_MAX_LIFETIME_SECONDS = 60;

// Used by Core (Sprint 3) and by tests. The private key must never live in the payment service.
export async function signServiceToken({
  privateKeyPem,
  issuer,
  audience,
  scope,
  subject = 'core-api',
  lifetimeSeconds = SERVICE_TOKEN_MAX_LIFETIME_SECONDS,
  now = new Date(),
}) {
  const key = await importPKCS8(privateKeyPem, 'EdDSA');
  const issuedAt = Math.floor(now.getTime() / 1000);
  return new SignJWT({ scope })
    .setProtectedHeader({ alg: 'EdDSA', typ: 'JWT' })
    .setIssuer(issuer)
    .setAudience(audience)
    .setSubject(subject)
    .setJti(randomUUID())
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + lifetimeSeconds)
    .sign(key);
}

export async function verifyServiceToken(token, { publicKeyPem, issuer, audience, requiredScope, now = new Date() }) {
  const reject = () => new ApiError(401, 'INVALID_API_KEY', 'Invalid or missing service credential');
  let payload;
  try {
    const key = await importSPKI(publicKeyPem, 'EdDSA');
    ({ payload } = await jwtVerify(token, key, {
      algorithms: ['EdDSA'],
      issuer,
      audience,
      currentDate: now,
      requiredClaims: ['iss', 'aud', 'iat', 'exp'],
    }));
  } catch {
    throw reject();
  }
  if (payload.exp - payload.iat > SERVICE_TOKEN_MAX_LIFETIME_SECONDS) throw reject();
  const scopes = typeof payload.scope === 'string' ? payload.scope.split(' ') : [];
  if (!scopes.includes(requiredScope)) throw new ApiError(403, 'FORBIDDEN', 'Service token scope is insufficient');
  return payload;
}