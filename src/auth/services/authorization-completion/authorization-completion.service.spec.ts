import { vi } from 'vitest';
import {
  AuthorizationCompletionService,
  GrantTypeNotAllowedError,
} from './authorization-completion.service.js';
import type { AuthorizationChallengeRepository } from '../../../repositories/authorization-challenge/authorization-challenge.repository.js';
import type { AuthorizationChallengeEntity } from '../../../databases/entities/oauth/authorization-challenge.entity.js';
import type { UserEntity } from '../../../databases/entities/user.entity.js';
import { AuthorizationDto } from '../../dtos/authorization.dto.js';
import { GrantTypes } from '../../grant-types/grant-type-implementation.js';

describe('AuthorizationCompletionService', () => {
  const user = { id: 1 } as UserEntity;
  const challenge = { id: 'code' } as AuthorizationChallengeEntity;
  const repo = {
    createWithPkceCodeChallenge: vi.fn().mockReturnValue(challenge),
    createForAuthorizationCode: vi.fn().mockReturnValue(challenge),
  };
  const service = new AuthorizationCompletionService(
    repo as unknown as AuthorizationChallengeRepository,
  );

  const request = (fields: Partial<AuthorizationDto>) =>
    Object.assign(new AuthorizationDto(), {
      client_id: 'client',
      redirect_url: 'https://app.example.com/callback',
      ...fields,
    });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('issues a PKCE code bound to the challenge and redirect URI', async () => {
    const authorization = request({
      grant_type: GrantTypes.PKCE,
      code_challenge: 'challenge',
      algorithm: 'sha256',
    });

    expect(service.complete(user, authorization)).toBe(challenge);
    expect(repo.createWithPkceCodeChallenge).toHaveBeenCalledWith(
      user,
      'client',
      {
        challenge: 'challenge',
        algorithm: 'sha256',
        redirect_uri: 'https://app.example.com/callback',
      },
    );
    expect(repo.createForAuthorizationCode).not.toHaveBeenCalled();
  });

  it('issues an authorization code bound to the redirect URI', async () => {
    const authorization = request({ grant_type: GrantTypes.AuthorizationCode });

    expect(service.complete(user, authorization)).toBe(challenge);
    expect(repo.createForAuthorizationCode).toHaveBeenCalledWith(
      user,
      'client',
      'https://app.example.com/callback',
    );
    expect(repo.createWithPkceCodeChallenge).not.toHaveBeenCalled();
  });

  it.each([GrantTypes.ImplicitPassword, GrantTypes.RefreshToken])(
    'refuses the %s grant, which has no authorization page',
    async (grantType) => {
      expect(() =>
        service.complete(user, request({ grant_type: grantType })),
      ).toThrow(GrantTypeNotAllowedError);
      expect(repo.createWithPkceCodeChallenge).not.toHaveBeenCalled();
      expect(repo.createForAuthorizationCode).not.toHaveBeenCalled();
    },
  );
});
