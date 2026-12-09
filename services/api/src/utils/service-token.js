import { randomUUID } from 'node:crypto';
import { SignJWT, importPKCS8 } from 'jose';

export const SERVICE_TOKEN_LIFETIME_SECONDS = 60;

// Signs short-lived Ed25519 tokens for server-to-server calls.
// The private key stays in the API service; the payment service only holds the public key.
export function createServiceTokenSigner({ privateKeyPem, issuer, audience, subject = 'core-api', now = () => new Date() }) {
  let keyPromise;
  return async function signServiceToken(scope) {
    keyPromise ??= importPKCS8(privateKeyPem, 'EdDSA').catch((error) => {
      keyPromise = undefined;
      throw error;
    });
    const key = await keyPromise;
    const issuedAt = Math.floor(now().getTime() / 1000);
    return new SignJWT({ scope })
      .setProtectedHeader({ alg: 'EdDSA', typ: 'JWT' })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject(subject)
      .setJti(randomUUID())
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + SERVICE_TOKEN_LIFETIME_SECONDS)
      .sign(key);
  };
}