export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function errorBody(error, requestId) {
  const body = {
    code: error.code,
    message: error.message,
    requestId,
  };
  if (error.details) body.details = error.details;
  return { error: body };
}
