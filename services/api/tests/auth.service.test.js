import bcrypt from 'bcrypt';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../src/services/auth.service.js';

const baseUser = {
  id: '4f4d9d91-5324-4f30-a54e-a73567eb8cf7',
  email: 'an@example.com',
  full_name: 'Nguyen Van An',
  role: 'customer',
  status: 'active',
  email_verified_at: new Date('2026-12-01T00:00:00Z'),
};

let passwordHash;

beforeAll(async () => {
  passwordHash = await bcrypt.hash('strong-password', 4);
});

function repositoryWith(overrides = {}) {
  return {
    createUser: vi.fn(),
    findUserByEmail: vi.fn().mockResolvedValue({ ...baseUser, password_hash: passwordHash }),
    createRefreshToken: vi.fn().mockResolvedValue({}),
    rotateRefreshToken: vi.fn(),
    ...overrides,
  };
}

describe('AuthService', () => {
  it('creates a customer without verification and maps duplicate email', async () => {
    const repository = repositoryWith({
      createUser: vi.fn().mockResolvedValue({ ...baseUser, email_verified_at: null }),
    });
    const service = new AuthService(repository);
    const result = await service.register({ fullName: 'Nguyen Van An', email: 'an@example.com', password: 'strong-password' });
    expect(result.emailVerified).toBe(false);
    expect(repository.createUser).toHaveBeenCalledWith(expect.objectContaining({ role: 'customer', status: 'active' }));
    expect(repository.createUser.mock.calls[0][0].password_hash).not.toBe('strong-password');

    repository.createUser.mockRejectedValueOnce(Object.assign(new Error('unique'), { code: '23505' }));
    await expect(service.register({ fullName: 'An Nguyen', email: 'an@example.com', password: 'another-password' }))
      .rejects.toMatchObject({ status: 409, code: 'EMAIL_ALREADY_EXISTS' });
  });

  it('logs in a verified active user and persists only a refresh hash', async () => {
    const repository = repositoryWith();
    const service = new AuthService(repository, { now: () => new Date('2026-12-02T00:00:00Z') });
    const result = await service.login({ email: 'an@example.com', password: 'strong-password' });
    expect(result.expiresIn).toBe(900);
    expect(result.user).toMatchObject({ email: 'an@example.com', emailVerified: true });
    const persisted = repository.createRefreshToken.mock.calls[0][0];
    expect(persisted.token_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(persisted.token_hash).not.toBe(result.refreshToken);
  });

  it.each([
    ['wrong password', { password: 'wrong-password' }, 'INVALID_CREDENTIALS'],
    ['unverified email', { email_verified_at: null }, 'EMAIL_NOT_VERIFIED'],
    ['locked account', { status: 'locked' }, 'ACCOUNT_INACTIVE'],
  ])('rejects %s', async (_label, change, code) => {
    const password = change.password ?? 'strong-password';
    const userChange = { ...change };
    delete userChange.password;
    const repository = repositoryWith({
      findUserByEmail: vi.fn().mockResolvedValue({ ...baseUser, password_hash: passwordHash, ...userChange }),
    });
    await expect(new AuthService(repository).login({ email: 'an@example.com', password })).rejects.toMatchObject({ code });
  });

  it.each([
    ['expired', 'TOKEN_EXPIRED'],
    ['invalid', 'TOKEN_INVALID'],
    ['reused', 'REFRESH_TOKEN_REUSED'],
  ])('maps %s refresh results', async (status, code) => {
    const repository = repositoryWith({ rotateRefreshToken: vi.fn().mockResolvedValue({ status }) });
    await expect(new AuthService(repository).refresh('refresh-token')).rejects.toMatchObject({ code });
  });

  it('returns a new access token after an atomic refresh rotation', async () => {
    const repository = repositoryWith({
      rotateRefreshToken: vi.fn().mockResolvedValue({ status: 'rotated', user: baseUser }),
    });
    const result = await new AuthService(repository).refresh('refresh-token');
    expect(result.accessToken).toBeTruthy();
    expect(result.refreshToken).not.toBe('refresh-token');
    expect(result.user.email).toBe('an@example.com');
  });
});
