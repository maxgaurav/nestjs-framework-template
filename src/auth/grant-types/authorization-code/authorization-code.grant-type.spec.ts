import { UnprocessableEntityException } from '@nestjs/common';
import { vi } from 'vitest';
import { AuthorizationCodeGrantType } from './authorization-code.grant-type.js';
import type { AuthorizationChallengeRepository } from '../../../repositories/authorization-challenge/authorization-challenge.repository.js';
import type { ClientRepository } from '../../../repositories/client/client.repository.js';

describe('AuthorizationCodeGrantType', () => {
  const user = { id: 1 };
  const client = { id: 'client', is_revoked: false };
  const code = (fields: { clientId?: string; revoked?: boolean } = {}) => ({
    user: { $: user },
    client: {
      id: fields.clientId ?? client.id,
      $: { ...client, is_revoked: fields.revoked ?? false },
    },
    redirect_uri: 'https://app.example.com/callback',
  });
  const challengeRepo = { consumeCode: vi.fn() };
  const clientRepo = { findForIdAndSecret: vi.fn() };
  const grant = new AuthorizationCodeGrantType(
    challengeRepo as unknown as AuthorizationChallengeRepository,
    clientRepo as unknown as ClientRepository,
  );
  const validate = (payload: Record<string, unknown> = {}) =>
    grant.validate({
      code: 'code',
      client_id: 'client',
      client_secret: 'secret',
      ...payload,
    } as never);

  beforeEach(() => {
    vi.resetAllMocks();
    clientRepo.findForIdAndSecret.mockResolvedValue(client);
  });

  it('returns the user and client the code was issued for', async () => {
    challengeRepo.consumeCode.mockResolvedValue(code());

    await expect(validate()).resolves.toEqual({
      user,
      client: expect.objectContaining({ id: 'client' }),
    });
  });

  it('accepts the redirect URI the code was issued for', async () => {
    challengeRepo.consumeCode.mockResolvedValue(code());

    await expect(
      validate({ redirect_uri: 'https://app.example.com/callback' }),
    ).resolves.toBeDefined();
  });

  it.each([
    { type: 'the code is unknown, used or expired', found: null },
    {
      type: 'the code was issued to another client',
      found: code({ clientId: 'other' }),
    },
    {
      type: 'the client was revoked after authorization',
      found: code({ revoked: true }),
    },
  ])('rejects when $type', async ({ found }) => {
    challengeRepo.consumeCode.mockResolvedValue(found);

    await expect(validate()).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
  });

  it('rejects another redirect URI', async () => {
    challengeRepo.consumeCode.mockResolvedValue(code());

    await expect(
      validate({ redirect_uri: 'https://app.example.com/other' }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('rejects without redeeming the code when the client does not authenticate', async () => {
    clientRepo.findForIdAndSecret.mockResolvedValue(null);

    await expect(validate({ client_secret: 'wrong' })).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    expect(challengeRepo.consumeCode).not.toHaveBeenCalled();
  });
});
