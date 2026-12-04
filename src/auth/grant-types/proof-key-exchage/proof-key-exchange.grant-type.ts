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
import { ClientEntity } from '../../../databases/entities/oauth/client.entity.js';
import { UserEntity } from '../../../databases/entities/user.entity.js';
import { AccessTokenDto } from '../../dtos/access-token.dto.js';
import { AuthorizationChallengeRepository } from '../../../repositories/authorization-challenge/authorization-challenge.repository.js';
import { LoggingDecorator } from '../../../common/decorators/logging.decorator.js';
import { pkceVerifierMatches } from '../../helpers/pkce/pkce.js';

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
  ): Promise<{ client: ClientEntity; user: UserEntity }> {
    const code = await this.authorizationChallengeRepo.consumeCode(
      payload.code as string,
    );

    // The verifier must match the challenge. A client id, when sent, must be the client the code
    // was issued to. A client revoked after the authorization step, or no longer registered for
    // PKCE, must not receive tokens.
    if (
      !code ||
      (payload.client_id != null && code.client.id !== payload.client_id) ||
      !pkceVerifierMatches(
        code.challenge,
        payload.code_verifier as string,
        code.algorithm,
      ) ||
      code.client.$.is_revoked ||
      code.client.$.grant_type !== GrantTypes.PKCE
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

    return { user: code.user.$, client: code.client.$ };
  }
}
