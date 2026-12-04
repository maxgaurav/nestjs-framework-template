import { Injectable } from '@nestjs/common';
import type { Transaction } from 'sequelize';
import { AuthorizationChallengeRepository } from '../../../repositories/authorization-challenge/authorization-challenge.repository.js';
import type { AuthorizationChallengeModel } from '../../../databases/models/oauth/authorization-challenge.model.js';
import type { UserModel } from '../../../databases/models/user.model.js';
import type { AuthorizationDto } from '../../dtos/authorization.dto.js';
import { GrantTypes } from '../../grant-types/grant-type-implementation.js';

export class GrantTypeNotAllowedError extends Error {
  constructor(grantType: string) {
    super(`Grant type ${grantType} is not allowed in authorization flow`);
  }
}

/**
 * The one place where a signed-in user becomes an authorization code. Every sign-in method on
 * the authorization page (password today; MFA, passkeys, Google, magic link later) resolves the
 * user, then calls `complete` with the validated authorization request.
 */
@Injectable()
export class AuthorizationCompletionService {
  constructor(
    private readonly authorizationChallengeRepo: AuthorizationChallengeRepository,
  ) {}

  /**
   * Issues the code (an authorization challenge) for the request's grant type
   * @param user who signed in
   * @param authorization what they authorize
   * @param transaction
   */
  public complete(
    user: UserModel,
    authorization: AuthorizationDto,
    transaction?: Transaction,
  ): Promise<AuthorizationChallengeModel> {
    switch (authorization.grant_type) {
      case GrantTypes.PKCE:
        return this.authorizationChallengeRepo.createWithPkceCodeChallenge(
          user,
          authorization.client_id,
          {
            challenge: authorization.code_challenge as string,
            algorithm: authorization.algorithm as string,
            redirect_uri: authorization.redirect_url,
          },
          transaction,
        );
      case GrantTypes.AuthorizationCode:
        return this.authorizationChallengeRepo.createForAuthorizationCode(
          user,
          authorization.client_id,
          authorization.redirect_url,
          transaction,
        );
      default:
        return Promise.reject(
          new GrantTypeNotAllowedError(authorization.grant_type),
        );
    }
  }
}
