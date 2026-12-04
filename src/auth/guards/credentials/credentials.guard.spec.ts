import {
  type ExecutionContext,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Request } from 'express';
import { LoginAccessTokenGuard } from '../login-access-token/login-access-token.guard.js';
import type { TokenRequestService } from '../../services/token-request/token-request.service.js';
import type { GrantTypeResult } from '../../grant-types/grant-type-implementation.js';
import { INVALID_CREDENTIALS } from './credentials.guard.js';

/**
 * The refusal mapping of the sign-in guards, in CredentialsGuard (exercised
 * through LoginAccessTokenGuard)
 */
describe('CredentialsGuard', () => {
  const guardResolving = (resolve: () => Promise<unknown>) => {
    const request = {} as Request;
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    const guard = new LoginAccessTokenGuard({
      validate: resolve,
    } as unknown as TokenRequestService);
    return { request, activate: () => guard.canActivate(context) };
  };

  it('turns an UnauthorizedException into a 422 with the credentials error', async () => {
    const { activate } = guardResolving(() =>
      Promise.reject(new UnauthorizedException()),
    );

    const error: unknown = await activate().catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect((error as UnprocessableEntityException).getResponse()).toEqual(
      expect.objectContaining({ message: INVALID_CREDENTIALS }),
    );
  });

  it.each([new UnprocessableEntityException(), new NotFoundException()])(
    'passes %s through unchanged',
    async (thrown) => {
      const { activate } = guardResolving(() => Promise.reject(thrown));
      await expect(activate()).rejects.toBe(thrown);
    },
  );

  it('answers 401 when nothing is resolved', async () => {
    const { activate } = guardResolving(() => Promise.resolve(null));
    await expect(activate()).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('stores the result on the request and lets it through', async () => {
    const grant = { user: { id: 1 }, client: { id: 'c' } } as GrantTypeResult;
    const { request, activate } = guardResolving(() => Promise.resolve(grant));

    expect(await activate()).toBe(true);
    expect(request.tokenGrant).toBe(grant);
  });
});
