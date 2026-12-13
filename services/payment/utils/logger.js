import pino from 'pino';

const redactPaths = [
  "req.headers['x-api-key']",
  'req.headers.authorization',
  'webhookSecret',
  '*.webhookSecret',
  'apiKey',
  '*.apiKey',
  'token',
  '*.token',
];

export function createLogger(destination) {
  return pino(
    {
      level: process.env.LOG_LEVEL ?? 'info',
      redact: { paths: redactPaths, censor: '[REDACTED]' },
    },
    destination,
  );
}

export const logger = createLogger();
