import { ApiError } from './api-error.js';

export function parseWith(schema, value, location = 'body') {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const details = result.error.issues.map((issue) => ({
    field: issue.path.join('.') || location,
    code: issue.code,
    message: issue.message,
  }));
  throw new ApiError(400, 'VALIDATION_ERROR', `Request ${location} is invalid`, details);
}