import { vi } from 'vitest';
import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { firstValueFrom } from 'rxjs';
import jwt from 'jsonwebtoken';
import { AccessTokenGuard } from './access-token.guard.js';
import type { AuthService } from '../../services/auth/auth.service.js';
import type { UserEntity } from '../../../databases/entities/user.entity.js';

describe('AccessTokenGuard', () => {
  const findUserByToken = vi.fn();
  const guard = new AccessTokenGuard({
    findUserByToken,
  } as unknown as AuthService);

  /** Runs the guard on a request with these headers */
  const run = async (headers: Record<string, string | undefined>) => {
    const request: { headers: typeof headers; user?: UserEntity } = {
      headers: { accept: 'application/json', ...headers },
    };
    const setHeader = vi.fn();
    const context = {
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => ({ setHeader }),
      }),
    } as unknown as ExecutionContext;
    try {
      const allowed = await firstValueFrom(guard.canActivate(context));
      return { allowed, user: request.user, setHeader };
    } catch (error) {
      return { error, setHeader };
    }
  };

  afterEach(() => {
    findUserByToken.mockReset();
  });

  it('lets a valid bearer token through with its user', async () => {
    const user = { id: 1 } as UserEntity;
    findUserByToken.mockResolvedValue(user);

    expect(await run({ authorization: 'Bearer token' })).toEqual(
      expect.objectContaining({ allowed: true, user }),
    );
    expect(findUserByToken).toHaveBeenCalledWith('token');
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
      expect(findUserByToken).not.toHaveBeenCalled();
    },
  );

  it.each([
    [
      'an unknown or expired token',
      () => findUserByToken.mockResolvedValue(null),
    ],
    [
      'a badly signed token',
      () => findUserByToken.mockRejectedValue(new jwt.JsonWebTokenError('bad')),
    ],
  ])('answers 401 invalid_token for %s', async (_case, arrange) => {
    arrange();
    const result = await run({ authorization: 'Bearer token' });

    expect(result.error).toBeInstanceOf(UnauthorizedException);
    expect(result.setHeader).toHaveBeenCalledWith(
      'WWW-Authenticate',
      'Bearer error="invalid_token"',
    );
  });

  it('passes other failures through', async () => {
    const failure = new Error('database down');
    findUserByToken.mockRejectedValue(failure);

    expect((await run({ authorization: 'Bearer token' })).error).toBe(failure);
  });

  it('answers 404 to a request that does not accept JSON', async () => {
    expect((await run({ accept: '*/*' })).error).toBeInstanceOf(
      NotFoundException,
    );
  });
});
