import bcrypt from 'bcrypt';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { AuthService, signAccessToken } from '../src/services/auth.service.js';

const baseUser = {
  id: '4f4d9d91-5324-4f30-a54e-a73567eb8cf7',
  email: 'an@example.com',
  full_name: 'Nguyen Van An',
  role: 'customer',
  status: 'active',
  email_verified_at: new Date('2026-12-01T00:00:00Z'),
  phone: '0901234567',
  cinema_id: null,
};

let passwordHash;

beforeAll(async () => {
  passwordHash = await bcrypt.hash('strong-password', 4);
});

function repositoryWith(overrides = {}) {
  return {
    createUser: vi.fn(),
    findUserByEmail: vi.fn().mockResolvedValue({ ...baseUser, password_hash: passwordHash }),
    findUserById: vi.fn().mockResolvedValue(baseUser),
    createRefreshToken: vi.fn().mockResolvedValue(baseUser),
    rotateRefreshToken: vi.fn(),
    updateProfile: vi.fn().mockResolvedValue(baseUser),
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

  it('reloads current role and cinema scope when authenticating an access token', async () => {
    const currentUser = { ...baseUser, role: 'manager', cinema_id: '1f2c27ad-b173-4eb3-9651-e889997e8514' };
    const repository = repositoryWith({ findUserById: vi.fn().mockResolvedValue(currentUser) });
    const token = await signAccessToken(baseUser);

    await expect(new AuthService(repository).authenticateAccessToken(token)).resolves.toEqual({
      userId: baseUser.id,
      role: 'manager',
      cinemaId: currentUser.cinema_id,
    });
  });

  it.each([
    ['locked account', { ...baseUser, status: 'locked' }, 'ACCOUNT_INACTIVE'],
    ['missing account', null, 'TOKEN_INVALID'],
  ])('rejects an access token for a %s', async (_label, currentUser, code) => {
    const repository = repositoryWith({ findUserById: vi.fn().mockResolvedValue(currentUser) });
    const token = await signAccessToken(baseUser);
    await expect(new AuthService(repository).authenticateAccessToken(token)).rejects.toMatchObject({ code });
  });

  it('distinguishes expired and invalid access tokens', async () => {
    const service = new AuthService(repositoryWith());
    const expired = await signAccessToken(baseUser, { issuedAt: Math.floor(Date.now() / 1000) - 901 });
    await expect(service.authenticateAccessToken(expired)).rejects.toMatchObject({ code: 'TOKEN_EXPIRED', status: 401 });
    await expect(service.authenticateAccessToken('not-a-jwt')).rejects.toMatchObject({ code: 'TOKEN_INVALID', status: 401 });
  });

  it('returns and updates only public profile fields', async () => {
    const updated = { ...baseUser, full_name: 'An Nguyen', phone: null };
    const repository = repositoryWith({ updateProfile: vi.fn().mockResolvedValue(updated) });
    const service = new AuthService(repository);

    expect(await service.getProfile(baseUser.id)).toEqual({
      id: baseUser.id,
      email: baseUser.email,
      fullName: baseUser.full_name,
      phone: baseUser.phone,
      role: baseUser.role,
      status: baseUser.status,
      emailVerified: true,
      cinemaId: null,
    });
    const profile = await service.updateProfile(baseUser.id, { fullName: 'An Nguyen', phone: null });
    expect(repository.updateProfile).toHaveBeenCalledWith(baseUser.id, { full_name: 'An Nguyen', phone: null });
    expect(profile).toMatchObject({ fullName: 'An Nguyen', phone: null });
    expect(profile).not.toHaveProperty('password_hash');
  });
});
