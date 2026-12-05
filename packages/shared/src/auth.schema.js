import { z } from 'zod';

const emailSchema = z
  .string()
  .trim()
  .min(1, 'Email is required')
  .max(254, 'Email must be at most 254 characters')
  .email('Email is invalid')
  .transform((email) => email.toLowerCase());

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .refine((password) => new TextEncoder().encode(password).length <= 72, {
    message: 'Password must be at most 72 UTF-8 bytes',
  });

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120),
    email: emailSchema,
    password: passwordSchema,
  })
  .strict();

export const loginSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1).max(72).refine((password) => new TextEncoder().encode(password).length <= 72, {
      message: 'Password must be at most 72 UTF-8 bytes',
    }),
  })
  .strict();

export const publicUserSchema = z
  .object({
    id: z.uuid(),
    email: emailSchema,
    fullName: z.string(),
    role: z.enum(['customer', 'staff', 'manager', 'admin']),
    status: z.enum(['active', 'locked', 'disabled']),
    emailVerified: z.boolean(),
  })
  .strict();

export const profileUserSchema = z
  .object({
    id: z.uuid(),
    email: emailSchema,
    fullName: z.string().min(2).max(120),
    phone: z.string().max(32).nullable(),
    role: z.enum(['customer', 'staff', 'manager', 'admin']),
    status: z.enum(['active', 'locked', 'disabled']),
    emailVerified: z.boolean(),
    cinemaId: z.uuid().nullable(),
  })
  .strict();

export const updateProfileSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120).optional(),
    phone: z.union([z.string().trim().max(32), z.null()]).optional(),
  })
  .strict()
  .refine((value) => value.fullName !== undefined || value.phone !== undefined, {
    message: 'At least one profile field is required',
  });
