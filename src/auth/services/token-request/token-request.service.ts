import {
  ForbiddenException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { TokenDelivery } from '../../helpers/token-delivery/token-delivery.js';
import { TokenCookiesService } from '../token-cookies/token-cookies.service.js';
import type { ClientEntity } from '../../../databases/entities/oauth/client.entity.js';
import type { Request } from 'express';
import { ModuleRef } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validate, validateOrReject } from 'class-validator';
import { AccessTokenDto } from '../../dtos/access-token.dto.js';
import { LoggingDecorator } from '../../../common/decorators/logging.decorator.js';
import {
  GrantTypeImplementationInstance,
  GrantTypeResult,
  TokenGrantTypes,
} from '../../grant-types/grant-type-implementation.js';
import { ImplicitPasswordGrantType } from '../../grant-types/implicit-password/implicit-password.grant-type.js';
import { AuthorizationCodeGrantType } from '../../grant-types/authorization-code/authorization-code.grant-type.js';
import { RefreshTokenGrantType } from '../../grant-types/refresh-token/refresh-token.grant-type.js';
import { ClientRepository } from '../../../repositories/client/client.repository.js';
import { OAuthError } from '../../errors/oauth-error/oauth.error.js';
import { clientCredentials } from '../../helpers/client-credentials/client-credentials.js';

/** The grants that authenticate their client here and answer RFC 6749 §5.2 errors */
const StandardGrants: Record<
  Exclude<TokenGrantTypes, TokenGrantTypes.Password>,
  GrantTypeImplementationInstance
> = {
  [TokenGrantTypes.AuthorizationCode]: AuthorizationCodeGrantType,
  [TokenGrantTypes.RefreshToken]: RefreshTokenGrantType,
};

const isStandardGrant = (
  value: unknown,
): value is keyof typeof StandardGrants =>
  typeof value === 'string' && Object.hasOwn(StandardGrants, value);

/**
 * Resolves what a token request (`POST /oauth/token`) grants. Called by LoginAccessTokenGuard.
 *
 * Standard grants (`authorization_code`, `refresh_token`): the client authenticates here (HTTP
 * Basic or the body, `ClientRepository.findForAuthentication`), and every refusal is an
 * RFC 6749 §5.2 `OAuthError`. The deprecated `password` grant keeps its own client check and its
 * 422 validation errors, as the apps migrating to it expect.
 */
@Injectable()
export class TokenRequestService {
  constructor(
    protected readonly moduleRef: ModuleRef,
    protected readonly clientRepo: ClientRepository,
    protected readonly tokenCookies: TokenCookiesService,
  ) {}

  @LoggingDecorator({
    messageBefore: 'Validating Access Token generation payload',
    messageAfter: 'Payload valid',
  })
  public async validate(request: Request): Promise<GrantTypeResult> {
    const body: Record<string, unknown> =
      (request.body as Record<string, unknown> | undefined) ?? {};
    const grantType = body['grant_type'];

    if (grantType === TokenGrantTypes.Password) {
      return this.passwordGrant(body);
    }
    if (!isStandardGrant(grantType)) {
      throw grantType === undefined || grantType === ''
        ? new OAuthError('invalid_request', 'grant_type is required')
        : new OAuthError(
            'unsupported_grant_type',
            `Supported: ${Object.keys(StandardGrants).join(', ')}`,
          );
    }

    const credentials = clientCredentials(request.headers.authorization, body);
    if (credentials.clientId === null) {
      throw new OAuthError('invalid_request', 'client_id is required');
    }
    const client = await this.clientRepo.findForAuthentication(
      credentials.clientId,
      credentials.clientSecret,
    );
    if (!client) {
      throw new OAuthError(
        'invalid_client',
        'Client authentication failed',
        credentials.basic,
      );
    }

    const payload = plainToInstance(AccessTokenDto, {
      ...body,
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
    });
    if (client.token_delivery === TokenDelivery.Cookie) {
      this.assertCookieClientOrigin(request, client);
      // The SPA cannot read its refresh token: it travels in the cookie
      payload.refresh_token ??= this.tokenCookies.refreshToken(request, client);
    }
    const [problem] = await validate(payload);
    if (problem) {
      throw new OAuthError(
        'invalid_request',
        Object.values(problem.constraints ?? {})[0] ??
          `${problem.property} is invalid`,
      );
    }

    const grant = await this.moduleRef.resolve(StandardGrants[grantType]);
    return grant.validate(payload, client);
  }

  /**
   * A cookie client's token requests come from one of its own origins: the browser sends
   * `Origin` on every cross-origin fetch, and nothing else may use its cookies
   */
  protected assertCookieClientOrigin(request: Request, client: ClientEntity) {
    const origin = request.headers.origin;
    if (!origin || !client.allowed_origins.includes(origin)) {
      throw new ForbiddenException(
        'This client only accepts token requests from its registered origins',
      );
    }
  }

  /** @deprecated The `password` grant, answered as before: 422 validation errors */
  protected async passwordGrant(
    body: Record<string, unknown>,
  ): Promise<GrantTypeResult> {
    const payload = plainToInstance(AccessTokenDto, body);
    try {
      await validateOrReject(payload);
    } catch (err) {
      throw new UnprocessableEntityException(err);
    }
    const grant = await this.moduleRef.resolve(ImplicitPasswordGrantType);
    return grant.validate(payload);
  }
}
