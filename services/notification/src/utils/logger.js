import pino from 'pino';

const redactPaths = [
  "req.headers['x-api-key']",
  'req.body.recipient.email',
  'req.body.tickets',
  'tickets',
  '*.tickets',
  'qrToken',
  '*.qrToken',
  'recipient.email',
  '*.recipient.email',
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
