import crypto from 'node:crypto';

/** Deterministic UUID v4-shaped id from a string (stable across re-seeds). */
export function uuid(name) {
  const h = crypto.createHash('md5').update(String(name)).digest('hex').split('');
  h[12] = '4';
  h[16] = '89ab'[parseInt(h[16], 16) % 4];
  const s = h.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20, 32)}`;
}

/** Readable fixed UUIDs matching examples in openapi-guest-booking-v1.yaml. */
export function fixed(digit, nn) {
  const d = String(digit);
  return `${d.repeat(8)}-${d.repeat(4)}-4${d.repeat(3)}-8${d.repeat(3)}-${d.repeat(10)}${nn}`;
}

export const ID = {
  movie: (n) => fixed('1', String(n).padStart(2, '0')),
  genre: (n) => fixed('2', String(n).padStart(2, '0')),
  cinema: (n) => fixed('3', String(n).padStart(2, '0')),
  auditorium: (n) => fixed('4', String(n).padStart(2, '0')),
  combo: (n) => fixed('5', String(n).padStart(2, '0')),
  user: (n) => fixed('6', String(n).padStart(2, '0')),
};

export const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
