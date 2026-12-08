import pino from 'pino';

const redactPaths = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.body.password',
  'req.body.qrToken',
  'res.headers.set-cookie',
  'accessToken',
  'refreshToken',
  'token',
  '*.accessToken',
  '*.refreshToken',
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
