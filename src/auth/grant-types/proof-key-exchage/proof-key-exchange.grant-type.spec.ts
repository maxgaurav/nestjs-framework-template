import { UnprocessableEntityException } from '@nestjs/common';
import { vi } from 'vitest';
import { createHash } from 'node:crypto';
import { ProofKeyExchangeGrantType } from './proof-key-exchange.grant-type.js';
import type { AuthorizationChallengeRepository } from '../../../repositories/authorization-challenge/authorization-challenge.repository.js';
import { GrantTypes } from '../grant-type-implementation.js';

describe('ProofKeyExchangeGrantType', () => {
  const verifier = 'a-code-verifier-of-enough-length-for-the-test';
  const user = { id: 1 };
  const code = (
    fields: {
      clientId?: string;
      revoked?: boolean;
      grantType?: GrantTypes;
    } = {},
  ) => ({
    user: { $: user },
    client: {
      id: fields.clientId ?? 'client',
      $: {
        id: fields.clientId ?? 'client',
        is_revoked: fields.revoked ?? false,
        grant_type: fields.grantType ?? GrantTypes.PKCE,
      },
    },
    challenge: createHash('sha256').update(verifier).digest('base64url'),
    algorithm: 'sha256',
  });
  const challengeRepo = { consumeCode: vi.fn() };
  const grant = new ProofKeyExchangeGrantType(
    challengeRepo as unknown as AuthorizationChallengeRepository,
  );
  const validate = (payload: Record<string, unknown> = {}) =>
    grant.validate({
      code: 'code',
      code_verifier: verifier,
      ...payload,
    } as never);

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('returns the user and client for a matching verifier', async () => {
    challengeRepo.consumeCode.mockResolvedValue(code());

    await expect(validate()).resolves.toEqual({
      user,
      client: expect.objectContaining({ id: 'client' }),
    });
  });

  it('accepts the client id the code was issued to', async () => {
    challengeRepo.consumeCode.mockResolvedValue(code());

    await expect(validate({ client_id: 'client' })).resolves.toBeDefined();
  });

  it.each([
    { type: 'the code is unknown, used or expired', found: null, payload: {} },
    {
      type: 'the verifier does not match',
      found: code(),
      payload: { code_verifier: 'wrong' },
    },
    {
      type: 'the code was issued to another client',
      found: code(),
      payload: { client_id: 'other' },
    },
    {
      type: 'the client was revoked after authorization',
      found: code({ revoked: true }),
      payload: {},
    },
    {
      type: 'the client is no longer registered for PKCE',
      found: code({ grantType: GrantTypes.AuthorizationCode }),
      payload: {},
    },
  ])('rejects when $type', async ({ found, payload }) => {
    challengeRepo.consumeCode.mockResolvedValue(found);

    await expect(validate(payload)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
  });
});
