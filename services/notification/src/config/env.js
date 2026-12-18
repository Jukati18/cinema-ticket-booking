import { z } from 'zod';

// Env is validated at startup (fail fast). Add new variables to the schema AND to .env.example.
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3003),
  SERVICE_NAME: z.string().default('notification'),
  INTERNAL_API_KEY: z.string().min(16).default('local-notification-api-key-change-me'),
  SMTP_HOST: z.string().min(1).default('127.0.0.1'),
  SMTP_PORT: z.coerce.number().int().positive().max(65535).default(1025),
  // Optional SMTP credentials for cloud providers; leave empty for Mailpit.
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  SMTP_FROM: z.string().min(1).default('Cinema Booking <no-reply@cinema.local>'),
}).superRefine((value, context) => {
  if (value.NODE_ENV === 'production' && value.INTERNAL_API_KEY === 'local-notification-api-key-change-me') {
    context.addIssue({
      code: 'custom',
      path: ['INTERNAL_API_KEY'],
      message: 'INTERNAL_API_KEY must be changed in production',
    });
  }
});

export const env = schema.parse(process.env);