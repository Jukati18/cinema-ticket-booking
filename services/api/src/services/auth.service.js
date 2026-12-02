import { createHash, randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import { jwtVerify, SignJWT } from 'jose';
import { publicUserSchema } from '@cinema/shared/auth';
import { env } from '../config/env.js';
import { ApiError } from '../utils/api-error.js';

const secret = new TextEncoder().encode(env.JWT_ACCESS_SECRET);

export function hashRefreshToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function toPublicUser(user) {
  return publicUserSchema.parse({
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    role: user.role,
    status: user.status,
    emailVerified: Boolean(user.email_verified_at),
  });
}

export async function signAccessToken(user, options = {}) {
  const issuedAt = options.issuedAt ?? Math.floor(Date.now() / 1000);
  return new SignJWT({ role: user.role })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(env.JWT_ISSUER)
    .setAudience(env.JWT_AUDIENCE)
    .setSubject(user.id)
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + env.ACCESS_TOKEN_TTL_SECONDS)
    .sign(secret);
}

export async function verifyAccessToken(token) {
  return jwtVerify(token, secret, {
    algorithms: ['HS256'],
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
  });
}

export class AuthService {
  constructor(repository, options = {}) {
    this.repository = repository;
    this.now = options.now ?? (() => new Date());
  }

  async register(input) {
    const passwordHash = await bcrypt.hash(input.password, 12);
    try {
      const user = await this.repository.createUser({
        email: input.email,
        password_hash: passwordHash,
        full_name: input.fullName,
        role: 'customer',
        status: 'active',
      });
      return toPublicUser(user);
    } catch (error) {
      if (error.code === '23505') {
        throw new ApiError(409, 'EMAIL_ALREADY_EXISTS', 'An account with this email already exists');
      }
      throw error;
    }
  }

  async login(input) {
    const user = await this.repository.findUserByEmail(input.email);
    const passwordMatches = user ? await bcrypt.compare(input.password, user.password_hash) : false;
    if (!user || !passwordMatches) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
    if (user.status !== 'active') throw new ApiError(403, 'ACCOUNT_INACTIVE', 'Account is not active');
    if (!user.email_verified_at) throw new ApiError(403, 'EMAIL_NOT_VERIFIED', 'Email address has not been verified');

    const refreshToken = randomBytes(48).toString('base64url');
    const now = this.now();
    await this.repository.createRefreshToken({
      user_id: user.id,
      family_id: randomUUID(),
      token_hash: hashRefreshToken(refreshToken),
      expires_at: new Date(now.getTime() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000),
    });

    return {
      accessToken: await signAccessToken(user),
      refreshToken,
      expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
      user: toPublicUser(user),
    };
  }

  async refresh(currentToken) {
    const nextToken = randomBytes(48).toString('base64url');
    const now = this.now();
    const result = await this.repository.rotateRefreshToken({
      tokenHash: hashRefreshToken(currentToken),
      newTokenHash: hashRefreshToken(nextToken),
      newExpiresAt: new Date(now.getTime() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000),
      now,
    });

    if (result.status === 'reused') {
      throw new ApiError(401, 'REFRESH_TOKEN_REUSED', 'Refresh token reuse was detected');
    }
    if (result.status === 'expired') {
      throw new ApiError(401, 'TOKEN_EXPIRED', 'Refresh token has expired');
    }
    if (result.status !== 'rotated') {
      throw new ApiError(401, 'TOKEN_INVALID', 'Refresh token is invalid');
    }

    return {
      accessToken: await signAccessToken(result.user),
      refreshToken: nextToken,
      expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
      user: toPublicUser(result.user),
    };
  }
}
