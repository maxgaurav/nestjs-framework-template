import { Injectable, Scope } from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  GrantTypeImplementation,
  GrantTypeResult,
  GrantTypes,
} from '../grant-type-implementation.js';
import { ClientEntity } from '../../../databases/entities/oauth/client.entity.js';
import { AccessTokenDto } from '../../dtos/access-token.dto.js';
import { AuthorizationChallengeRepository } from '../../../repositories/authorization-challenge/authorization-challenge.repository.js';
import { LoggingDecorator } from '../../../common/decorators/logging.decorator.js';
import { OAuthError } from '../../errors/oauth-error/oauth.error.js';
import { pkceVerifierMatches } from '../../helpers/pkce/pkce.js';

/** Client registrations that receive authorization codes */
const CODE_CLIENTS = new Set<string>([
  GrantTypes.PKCE,
  GrantTypes.AuthorizationCode,
]);

/**
 * RFC 6749 §4.1.3 `grant_type=authorization_code`, with PKCE (RFC 7636) when the authorization
 * request sent a challenge, which it must for a public client. The client has already
 * authenticated (`TokenRequestService`), so a code is only consumed by the client it belongs to
 * or burned by a wrong attempt from an authenticated one.
 */
@Injectable({ scope: Scope.TRANSIENT })
export class AuthorizationCodeGrantType implements GrantTypeImplementation {
  constructor(protected challengeRepo: AuthorizationChallengeRepository) {}

  @LoggingDecorator({
    messageBefore: 'Oauth2: redeeming an authorization code',
    messageAfter: 'Oauth2: authorization code redeemed',
  })
  public async validate(
    payload: AccessTokenDto,
    client: ClientEntity,
  ): Promise<GrantTypeResult> {
    if (!CODE_CLIENTS.has(client.grant_type)) {
      throw new OAuthError(
        'unauthorized_client',
        'The client is not registered for the authorization code flow',
      );
    }

    const code = isUUID(payload.code)
      ? await this.challengeRepo.consumeCode(payload.code as string)
      : null;
    const verifier = payload.code_verifier;
    const valid =
      !!code &&
      code.client.id === client.id &&
      code.redirect_uri === payload.redirect_uri &&
      (code.challenge === ''
        ? // No challenge: nothing to verify, and a public client always sends one
          verifier === null && client.secret !== null
        : verifier !== null && pkceVerifierMatches(code.challenge, verifier));
    if (!valid) {
      throw new OAuthError(
        'invalid_grant',
        'The code is invalid, expired, used, or issued for another client, redirect URI or verifier',
      );
    }

    return { user: code.user.$, client };
  }
}
