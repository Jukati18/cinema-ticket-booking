import { createHash, randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import { errors, jwtVerify, SignJWT } from 'jose';
import { profileUserSchema, publicUserSchema } from '@cinema/shared/auth';
import { env } from '../config/env.js';
import { ApiError } from '../utils/api-error.js';

const secret = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
const verificationAudience = `${env.JWT_AUDIENCE}:email-verification`;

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

export function toProfileUser(user) {
  return profileUserSchema.parse({
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    phone: user.phone ?? null,
    role: user.role,
    status: user.status,
    emailVerified: Boolean(user.email_verified_at),
    cinemaId: user.cinema_id ?? null,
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
    this.notificationClient = options.notificationClient;
  }

  async sendVerification(user, { requestId } = {}) {
    const token = await new SignJWT({ email: user.email })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer(env.JWT_ISSUER)
      .setAudience(verificationAudience)
      .setSubject(user.id)
      .setExpirationTime('30m')
      .sign(secret);
    const url = new URL('/verify-email', env.AUTH_ALLOWED_ORIGINS[0]);
    url.hash = new URLSearchParams({ token }).toString();
    await this.notificationClient.sendEmailVerification({ email: user.email, url: url.href }, { requestId });
  }

  async verifyEmail(token) {
    let payload;
    try {
      ({ payload } = await jwtVerify(token, secret, {
        algorithms: ['HS256'], issuer: env.JWT_ISSUER, audience: verificationAudience,
      }));
    } catch {
      throw new ApiError(400, 'INVALID_VERIFICATION_TOKEN', 'Verification link is invalid or expired');
    }
    if (!await this.repository.markEmailVerified({ id: payload.sub, email: payload.email }, this.now())) {
      throw new ApiError(400, 'INVALID_VERIFICATION_TOKEN', 'Verification link is invalid or expired');
    }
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
      if (this.notificationClient?.sendEmailVerification) await this.sendVerification(user, { requestId: input.requestId });
      return toPublicUser(user);
    } catch (error) {
      if (error.code === '23505') {
        throw new ApiError(409, 'EMAIL_ALREADY_EXISTS', 'An account with this email already exists');
      }
      throw error;
    }
  }

  async authenticateAccessToken(token) {
    let payload;
    try {
      ({ payload } = await verifyAccessToken(token));
    } catch (error) {
      if (error instanceof errors.JWTExpired) {
        throw new ApiError(401, 'TOKEN_EXPIRED', 'Access token has expired');
      }
      throw new ApiError(401, 'TOKEN_INVALID', 'Access token is invalid');
    }

    if (!payload.sub) throw new ApiError(401, 'TOKEN_INVALID', 'Access token subject is invalid');
    const user = await this.repository.findUserById(payload.sub);
    if (!user) throw new ApiError(401, 'TOKEN_INVALID', 'Access token user is invalid');
    if (user.status !== 'active') throw new ApiError(403, 'ACCOUNT_INACTIVE', 'Account is not active');
    if (!user.email_verified_at) {
      throw new ApiError(403, 'EMAIL_NOT_VERIFIED', 'Email address has not been verified');
    }

    return {
      userId: user.id,
      role: user.role,
      cinemaId: user.cinema_id ?? null,
    };
  }

  async getProfile(userId) {
    const user = await this.repository.findUserById(userId);
    if (!user) throw new ApiError(404, 'NOT_FOUND', 'User profile was not found');
    return toProfileUser(user);
  }

  async updateProfile(userId, input) {
    const changes = {};
    if (input.fullName !== undefined) changes.full_name = input.fullName;
    if (input.phone !== undefined) changes.phone = input.phone;
    const user = await this.repository.updateProfile(userId, changes);
    if (!user) throw new ApiError(404, 'NOT_FOUND', 'User profile was not found');
    return toProfileUser(user);
  }

  async login(input) {
    const user = await this.repository.findUserByEmail(input.email);
    const passwordMatches = user ? await bcrypt.compare(input.password, user.password_hash) : false;
    if (!user || !passwordMatches) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
    if (user.status !== 'active') throw new ApiError(403, 'ACCOUNT_INACTIVE', 'Account is not active');
    if (!user.email_verified_at) {
      if (this.notificationClient?.sendEmailVerification) await this.sendVerification(user, { requestId: input.requestId });
      throw new ApiError(403, 'EMAIL_NOT_VERIFIED', 'Email address has not been verified');
    }

    const refreshToken = randomBytes(48).toString('base64url');
    const now = this.now();
    const sessionUser = await this.repository.createRefreshToken({
      user_id: user.id,
      family_id: randomUUID(),
      token_hash: hashRefreshToken(refreshToken),
      expires_at: new Date(now.getTime() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000),
    });
    if (!sessionUser) throw new ApiError(403, 'ACCOUNT_INACTIVE', 'Account is not active');

    return {
      accessToken: await signAccessToken(sessionUser),
      refreshToken,
      expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
      user: toPublicUser(sessionUser),
    };
  }

  async logout(token) {
    if (token) await this.repository.revokeRefreshSession(hashRefreshToken(token), this.now());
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
