import { ApiError } from './api-error.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const POSITIVE_INT_REGEX = /^[1-9]\d*$/;

export function assertKnownQueryKeys(query, allowedKeys) {
  const allowed = new Set(allowedKeys);
  const details = [];

  for (const [key, value] of Object.entries(query ?? {})) {
    if (!allowed.has(key)) {
      details.push({
        field: key,
        code: 'unknown_parameter',
        message: `Unknown query parameter "${key}"`,
      });
    } else if (Array.isArray(value)) {
      details.push({
        field: key,
        code: 'duplicate_parameter',
        message: `Query parameter "${key}" must not be repeated`,
      });
    }
  }

  if (details.length > 0) {
    throw new ApiError(400, 'INVALID_QUERY', 'Invalid query parameters', details);
  }
}

export function parsePagination(query = {}) {
  const details = [];
  let page = 1;
  let pageSize = 20;

  if (query.page !== undefined) {
    const raw = String(query.page);
    if (!POSITIVE_INT_REGEX.test(raw) || !Number.isSafeInteger(Number(raw))) {
      details.push({
        field: 'page',
        code: 'invalid_page',
        message: 'page must be an integer greater than or equal to 1',
      });
    } else {
      page = Number(raw);
    }
  }

  if (query.pageSize !== undefined) {
    const raw = String(query.pageSize);
    if (!POSITIVE_INT_REGEX.test(raw)) {
      details.push({
        field: 'pageSize',
        code: 'invalid_page_size',
        message: 'pageSize must be an integer between 1 and 100',
      });
    } else {
      pageSize = Number(raw);
      if (pageSize > 100) {
        details.push({
          field: 'pageSize',
          code: 'max_page_size_exceeded',
          message: 'pageSize must be at most 100',
        });
      }
    }
  }

  const offset = (page - 1) * pageSize;
  if (!Number.isSafeInteger(offset)) {
    details.push({ field: 'page', code: 'invalid_page', message: 'Page offset is too large' });
  }
  if (details.length > 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Pagination parameters are invalid', details);
  }

  return { page, pageSize, offset };
}

export function buildPaginationMeta(page, pageSize, totalItems) {
  return {
    page,
    pageSize,
    totalItems,
    totalPages: totalItems === 0 ? 0 : Math.ceil(totalItems / pageSize),
  };
}

export function parseSort(rawSort, allowedMap, defaultSort) {
  const value = rawSort === undefined ? defaultSort : String(rawSort);
  if (!value) {
    throw new ApiError(400, 'INVALID_QUERY', 'Sort parameter must not be empty', [
      { field: 'sort', code: 'invalid_sort', message: 'Sort parameter must not be empty' },
    ]);
  }

  const tokens = value.split(',');
  const seen = new Set();
  const parsed = [];

  for (const token of tokens) {
    if (!token || token === '-') {
      throw new ApiError(400, 'INVALID_QUERY', 'Invalid sort parameter', [
        { field: 'sort', code: 'invalid_sort', message: `Invalid sort token "${token}"` },
      ]);
    }

    const desc = token.startsWith('-');
    const field = desc ? token.slice(1) : token;
    const column = Object.hasOwn(allowedMap, field) ? allowedMap[field] : null;

    if (!column) {
      throw new ApiError(400, 'INVALID_QUERY', `Unsupported sort field "${field}"`, [
        {
          field: 'sort',
          code: 'invalid_sort',
          message: `Allowed sort fields: ${Object.keys(allowedMap).join(', ')}`,
        },
      ]);
    }

    if (seen.has(field)) {
      throw new ApiError(400, 'INVALID_QUERY', `Duplicate sort field "${field}"`, [
        { field: 'sort', code: 'duplicate_sort', message: `Sort field "${field}" was specified more than once` },
      ]);
    }

    seen.add(field);
    parsed.push({ field, column, direction: desc ? 'desc' : 'asc' });
  }

  return parsed;
}

export function parseUuidParam(value, fieldName = 'id') {
  if (typeof value !== 'string' || !UUID_REGEX.test(value)) {
    throw new ApiError(400, 'VALIDATION_ERROR', `Invalid UUID parameter "${fieldName}"`, [
      { field: fieldName, code: 'invalid_uuid', message: `${fieldName} must be a valid UUID` },
    ]);
  }
  return value;
}

export function escapeLikePattern(input) {
  return input.replace(/[\\%_]/g, '\\$&');
}

export function parseBooleanQuery(value, fieldName) {
  if (value === undefined) return false;
  const raw = String(value);
  if (raw !== 'true' && raw !== 'false') {
    throw new ApiError(400, 'INVALID_QUERY', `Invalid ${fieldName} parameter`, [
      { field: fieldName, code: 'invalid_boolean', message: `${fieldName} must be true or false` },
    ]);
  }
  return raw === 'true';
}

export function parseBody(schema, body) {
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  const details = result.error.issues.map((issue) => ({
    field: issue.path.join('.') || 'body',
    code: issue.code,
    message: issue.message,
  }));
  throw new ApiError(400, 'VALIDATION_ERROR', 'Request payload failed validation', details);
}

