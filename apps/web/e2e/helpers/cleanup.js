import { API_BASE_URL, WEB_BASE_URL } from './auth.js';

export const E2E_PREFIX = 'E2E-SCRUM58-';

export function uniqueTag(label = 'item') {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  return `${E2E_PREFIX}${label}-${suffix}`;
}

export async function apiRequest(request, token, method, path, data) {
  const headers = {
    Origin: WEB_BASE_URL,
    Authorization: `Bearer ${token}`,
  };
  if (data !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const url = `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
  return request.fetch(url, {
    method,
    headers,
    data,
  });
}

async function safeDelete(request, token, path) {
  try {
    const res = await apiRequest(request, token, 'DELETE', path);
    if (!res.ok() && res.status() !== 404 && res.status() !== 409) {
      // Best-effort cleanup; log only unexpected failures.
      console.warn(`Cleanup DELETE ${path} returned ${res.status()}`);
    }
  } catch (err) {
    console.warn(`Cleanup DELETE ${path} failed: ${err.message}`);
  }
}

/**
 * Clean up E2E-created entities in reverse dependency order.
 * Expects `{ showtimes, combos, pricingRules, movies, genres, screens, cinemas }`.
 */
export async function cleanupEntities(request, token, created = {}) {
  if (!token) return;

  for (const id of created.showtimes || []) {
    await safeDelete(request, token, `/showtimes/${id}`);
  }
  for (const id of created.combos || []) {
    await safeDelete(request, token, `/combos/${id}`);
  }
  for (const id of created.pricingRules || []) {
    await safeDelete(request, token, `/pricing-rules/${id}`);
  }
  for (const id of created.movies || []) {
    await safeDelete(request, token, `/movies/${id}`);
  }
  for (const id of created.genres || []) {
    await safeDelete(request, token, `/genres/${id}`);
  }
  for (const id of created.screens || []) {
    await safeDelete(request, token, `/screens/${id}`);
  }
  for (const id of created.cinemas || []) {
    await safeDelete(request, token, `/cinemas/${id}`);
  }
}
