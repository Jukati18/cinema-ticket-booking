// Production must authenticate to the payment service with an Ed25519 service token.
// Without this check an empty private key would silently fall back to X-Api-Key.
export function assertProductionServiceToken({ nodeEnv, privateKey }) {
  if (nodeEnv === 'production' && !privateKey?.trim()) {
    throw new Error('SERVICE_TOKEN_PRIVATE_KEY is required when NODE_ENV is "production"');
  }
}
