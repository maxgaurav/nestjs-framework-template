import {
  Injectable,
  Scope,
  UnauthorizedException,
  UnprocessableEntityException,
  ValidationError,
} from '@nestjs/common';
import {
  GrantTypeImplementation,
  GrantTypes,
} from '../grant-type-implementation.js';
import { ClientEntity } from '../../../databases/entities/oauth/client.entity.js';
import { UserEntity } from '../../../databases/entities/user.entity.js';
import { AuthService } from '../../services/auth/auth.service.js';
import { ClientRepository } from '../../../repositories/client/client.repository.js';
import { AccessTokenDto } from '../../dtos/access-token.dto.js';
import { LoggingDecorator } from '../../../common/decorators/logging.decorator.js';
import { MfaService } from '@nestjs/authentication';
import { OAuthError } from '../../errors/oauth-error/oauth.error.js';
import { toPackageUserId } from '../../helpers/package-user-id/package-user-id.js';

/**
 * @deprecated The `password` grant (RFC 6749 §4.3, removed in OAuth 2.1) is kept only for apps
 * migrating from older codebases. It is kept, but stays deprecated: do not extend it or build
 * new apps on it.
 */
@Injectable({ scope: Scope.TRANSIENT })
export class ImplicitPasswordGrantType implements GrantTypeImplementation {
  constructor(
    protected authService: AuthService,
    protected clientRepo: ClientRepository,
    protected mfa: MfaService,
  ) {}

  @LoggingDecorator({
    messageBefore:
      'Oauth2: using implicit password to find user with email and password provided along with client credentials',
    messageAfter:
      'Oauth2: credentials provided are correct for email and password',
  })
  public async validate(
    payload: AccessTokenDto,
  ): Promise<{ client: ClientEntity; user: UserEntity }> {
    const client = await this.clientRepo.findForIdAndSecret(
      payload.client_id as string,
      payload.client_secret as string,
    );

    // Only active clients registered for the password grant may use it
    if (!client || client.grant_type !== GrantTypes.ImplicitPassword) {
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

    const user = await this.authService.validateForPassword(
      payload.email as string,
      payload.password as string,
    );

    if (!user) {
      throw new UnauthorizedException();
    }

    // This grant has no second step: it must not become a way around MFA
    if (
      client.require_mfa ||
      (await this.mfa.isEnrolled(toPackageUserId(user.id)))
    ) {
      throw new OAuthError(
        'invalid_grant',
        'This account uses two-factor authentication: sign in through the authorization page',
      );
    }

    return {
      user,
      client,
    };
  }
}
