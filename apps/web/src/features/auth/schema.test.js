import { describe, expect, it } from 'vitest';
import { registerSchema } from './schema.js';

describe('shared authentication schema', () => {
  const valid = { fullName: 'Nguyen Van An', email: ' An@Example.COM ', password: 'strong-password' };

  it('normalizes email to lowercase', () => {
    expect(registerSchema.parse(valid).email).toBe('an@example.com');
  });

  it('rejects unknown fields including role', () => {
    expect(() => registerSchema.parse({ ...valid, role: 'admin' })).toThrow();
  });

  it('rejects short and overlong passwords', () => {
    expect(() => registerSchema.parse({ ...valid, password: 'short' })).toThrow();
    expect(() => registerSchema.parse({ ...valid, password: 'a'.repeat(73) })).toThrow();
  });

  it('rejects passwords longer than 72 UTF-8 bytes', () => {
    expect(() => registerSchema.parse({ ...valid, password: 'đ'.repeat(40) })).toThrow();
  });
});
