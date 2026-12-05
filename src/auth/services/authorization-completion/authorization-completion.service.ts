import { Injectable } from '@nestjs/common';
import { AuthorizationChallengeRepository } from '../../../repositories/authorization-challenge/authorization-challenge.repository.js';
import type { AuthorizationChallengeEntity } from '../../../databases/entities/oauth/authorization-challenge.entity.js';
import type { UserEntity } from '../../../databases/entities/user.entity.js';
import type { AuthorizationDto } from '../../dtos/authorization.dto.js';

/**
 * The one place where a signed-in user becomes an authorization code. Every sign-in method on
 * the authorization page (password today; MFA, passkeys, Google, magic link later) resolves the
 * user, then calls `complete` with the authorization request, which
 * `AuthorizationRequestService` accepted before the sign-in page was shown.
 */
@Injectable()
export class AuthorizationCompletionService {
  constructor(
    private readonly authorizationChallengeRepo: AuthorizationChallengeRepository,
  ) {}

  /**
   * Issues the code, bound to the redirect URI and the PKCE challenge when one was sent
   * @param user who signed in
   * @param authorization what they authorize
   */
  public complete(
    user: UserEntity,
    authorization: AuthorizationDto,
  ): AuthorizationChallengeEntity {
    return this.authorizationChallengeRepo.createCode(
      user,
      authorization.client_id,
      authorization.redirect_uri,
      typeof authorization.code_challenge === 'string'
        ? authorization.code_challenge
        : null,
    );
  }
}
