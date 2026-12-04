import { GrantTypeImplementation } from '../grant-type-implementation.js';
import { ClientEntity } from '../../../databases/entities/oauth/client.entity.js';
import { UserEntity } from '../../../databases/entities/user.entity.js';
import {
  Injectable,
  Scope,
  UnprocessableEntityException,
  ValidationError,
} from '@nestjs/common';
import { AccessTokenDto } from '../../dtos/access-token.dto.js';
import { AuthorizationChallengeRepository } from '../../../repositories/authorization-challenge/authorization-challenge.repository.js';
import { LoggingDecorator } from '../../../common/decorators/logging.decorator.js';
import { ClientRepository } from '../../../repositories/client/client.repository.js';

@Injectable({ scope: Scope.TRANSIENT })
export class AuthorizationCodeGrantType implements GrantTypeImplementation {
  constructor(
    protected challengeRepo: AuthorizationChallengeRepository,
    protected clientRepo: ClientRepository,
  ) {}

  /**
   * Validates the payload for authorization code grant type with code provided
   * @param payload
   */
  @LoggingDecorator({
    messageBefore:
      'Oauth2: verifying code and client id for authorization code grant type',
    messageAfter: 'Oauth2: Verification of authorization code grant successful',
  })
  public async validate(
    payload: Required<AccessTokenDto>,
  ): Promise<{ client: ClientEntity; user: UserEntity }> {
    // RFC 6749 §4.1.3: the client authenticates (active client, matching secret) before its
    // code is redeemed; an unauthenticated attempt does not consume the code
    const client = await this.clientRepo.findForIdAndSecret(
      payload.client_id as string,
      payload.client_secret as string,
    );
    const code = client
      ? await this.challengeRepo.consumeCode(payload.code as string)
      : null;
    // Optional; when sent it must be the redirect URI the code was issued for
    const redirectUri = payload.redirect_uri ?? payload.redirect_url;
    // The code must have been issued to this client (which must still be active after the
    // authorization step)
    if (
      !client ||
      !code ||
      code.client.id !== client.id ||
      (redirectUri != null && code.redirect_uri !== redirectUri) ||
      code.client.$.is_revoked
    ) {
      const errors: ValidationError[] = [
        {
          property: 'credentials',
          constraints: {
            credentials: 'Client credentials are invalid',
          },
          children: [],
        },
      ];

      throw new UnprocessableEntityException(errors);
    }

    return { user: code.user.$, client: code.client.$ };
  }
}
