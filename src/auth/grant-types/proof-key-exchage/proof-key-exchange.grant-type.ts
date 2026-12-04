import {
  GrantTypeImplementation,
  GrantTypes,
} from '../grant-type-implementation.js';
import {
  Injectable,
  Scope,
  UnprocessableEntityException,
  ValidationError,
} from '@nestjs/common';
import { ClientModel } from '../../../databases/models/oauth/client.model.js';
import { UserModel } from '../../../databases/models/user.model.js';
import { AccessTokenDto } from '../../dtos/access-token.dto.js';
import { AuthorizationChallengeRepository } from '../../../repositories/authorization-challenge/authorization-challenge.repository.js';
import { LoggingDecorator } from '../../../common/decorators/logging.decorator.js';

@Injectable({ scope: Scope.TRANSIENT })
export class ProofKeyExchangeGrantType implements GrantTypeImplementation {
  constructor(
    protected authorizationChallengeRepo: AuthorizationChallengeRepository,
  ) {}

  @LoggingDecorator({
    messageBefore: 'Oauth2: validating challenge with code verifier',
    messageAfter:
      'Oauth2: Challenge stored for the code is valid for the code verifier provided',
  })
  public async validate(
    payload: Required<AccessTokenDto>,
  ): Promise<{ client: ClientModel; user: UserModel }> {
    const result = await this.authorizationChallengeRepo.verifyChallenge(
      payload.code as string,
      payload.code_verifier as string,
      // Optional with the current parameter names, so existing apps keep working; when sent it
      // must be the client the code was issued to
      payload.client_id,
    );

    // A client revoked after the authorization step, or no longer registered for PKCE, must not
    // receive tokens
    if (
      !result ||
      result.client.is_revoked ||
      result.client.grant_type !== GrantTypes.PKCE
    ) {
      const errors: ValidationError[] = [
        {
          property: 'code_verifier',
          constraints: {
            credentials: 'Code verifier mismatch',
          },
          children: [],
        },
      ];
      throw new UnprocessableEntityException(errors);
    }

    return { user: result.user, client: result.client };
  }
}
