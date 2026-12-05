import { vi } from 'vitest';
import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import { AccessTokenGuard } from './access-token.guard.js';
import type { AuthService } from '../../services/auth/auth.service.js';
import type { ClientRepository } from '../../../repositories/client/client.repository.js';
import { TokenCookiesService } from '../../services/token-cookies/token-cookies.service.js';
import type { UserEntity } from '../../../databases/entities/user.entity.js';

describe('AccessTokenGuard (bearer header)', () => {
  const findActiveAccessToken = vi.fn();
  const findCookieClientForOrigin = vi.fn().mockResolvedValue(null);
  // Cookie clients are covered end to end (test/auth/cookie-mode.e2e-spec.ts)
  const guard = new AccessTokenGuard(
    { findActiveAccessToken } as unknown as AuthService,
    { findCookieClientForOrigin } as unknown as ClientRepository,
    new TokenCookiesService(),
  );

  /** Runs the guard on a GET with these headers */
  const run = async (headers: Record<string, string | undefined>) => {
    const request: {
      method: string;
      headers: typeof headers;
      user?: UserEntity;
    } = { method: 'GET', headers: { accept: 'application/json', ...headers } };
    const setHeader = vi.fn();
    const context = {
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => ({ setHeader }),
      }),
    } as unknown as ExecutionContext;
    try {
      const allowed = await guard.canActivate(context);
      return { allowed, user: request.user, setHeader };
    } catch (error) {
      return { error, setHeader };
    }
  };

  afterEach(() => {
    findActiveAccessToken.mockReset();
  });

  it('lets a valid bearer token through with its user', async () => {
    const user = { id: 1 } as UserEntity;
    findActiveAccessToken.mockResolvedValue({ user: { $: user } });

    expect(await run({ authorization: 'Bearer token' })).toEqual(
      expect.objectContaining({ allowed: true, user }),
    );
    expect(findActiveAccessToken).toHaveBeenCalledWith('token');
  });

  it.each([undefined, 'Basic abc', 'token'])(
    'answers 401 without an error code when no bearer token is sent (%j)',
    async (authorization) => {
      const result = await run({ authorization });

      expect(result.error).toBeInstanceOf(UnauthorizedException);
      expect(result.setHeader).toHaveBeenCalledWith(
        'WWW-Authenticate',
        'Bearer',
      );
      expect(findActiveAccessToken).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['an unknown or expired token', null],
    ['a client-only token (no user)', { user: null }],
  ])('answers 401 invalid_token for %s', async (_case, found) => {
    findActiveAccessToken.mockResolvedValue(found);
    const result = await run({ authorization: 'Bearer token' });

    expect(result.error).toBeInstanceOf(UnauthorizedException);
    expect(result.setHeader).toHaveBeenCalledWith(
      'WWW-Authenticate',
      'Bearer error="invalid_token"',
    );
  });

  it('answers 401 invalid_token for a badly signed token', async () => {
    findActiveAccessToken.mockRejectedValue(new jwt.JsonWebTokenError('bad'));
    const result = await run({ authorization: 'Bearer token' });

    expect(result.error).toBeInstanceOf(UnauthorizedException);
    expect(result.setHeader).toHaveBeenCalledWith(
      'WWW-Authenticate',
      'Bearer error="invalid_token"',
    );
  });

  it('passes other failures through', async () => {
    const failure = new Error('database down');
    findActiveAccessToken.mockRejectedValue(failure);

    expect((await run({ authorization: 'Bearer token' })).error).toBe(failure);
  });

  it('answers 404 to a request that does not accept JSON', async () => {
    expect((await run({ accept: '*/*' })).error).toBeInstanceOf(
      NotFoundException,
    );
  });
});
