import { createHash, timingSafeEqual } from 'node:crypto';

// Hash both sides first so the comparison is constant time even when lengths differ.
export function safeEqual(a, b) {
  const left = createHash('sha256').update(String(a)).digest();
  const right = createHash('sha256').update(String(b)).digest();
  return timingSafeEqual(left, right);
}