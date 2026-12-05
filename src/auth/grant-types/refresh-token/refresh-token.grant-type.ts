import {
  Injectable,
  Logger,
  Scope,
  UnprocessableEntityException,
  ValidationError,
} from '@nestjs/common';
import {
  GrantTypeImplementation,
  GrantTypeResult,
} from '../grant-type-implementation.js';
import { AuthService } from '../../services/auth/auth.service.js';
import { ClientRepository } from '../../../repositories/client/client.repository.js';
import { AccessTokenRepository } from '../../../repositories/access-token/access-token.repository.js';
import { AccessTokenDto } from '../../dtos/access-token.dto.js';
import { LoggingDecorator } from '../../../common/decorators/logging.decorator.js';
import {
  isExchangeable,
  withinReuseGrace,
} from '../../helpers/token-lifetime/token-lifetime.js';
import { invalidRefreshToken } from './invalid-refresh-token.js';

/**
 * RFC 6749 §6 refresh: `grant_type=refresh_token` with `refresh_token`, `client_id`,
 * `client_secret` on the token endpoint. The refresh token must belong to the authenticating
 * client and be exchangeable (unexpired, unrotated, its family not revoked); the token endpoint
 * then rotates it inside the request transaction (`TokenIssuerService.refresh`).
 *
 * Reuse detection (RFC 9700 §4.14): a rotated token presented again within the
 * grace window is a retry and passes (it gets its successor pair again); after the window it is
 * treated as stolen and its whole family is revoked.
 */
@Injectable({ scope: Scope.TRANSIENT })
export class RefreshTokenGrantType implements GrantTypeImplementation {
  private readonly logger = new Logger(RefreshTokenGrantType.name);

  constructor(
    protected authService: AuthService,
    protected clientRepo: ClientRepository,
    protected accessTokenRepo: AccessTokenRepository,
  ) {}

  @LoggingDecorator({
    messageBefore: 'Oauth2: validating refresh token grant',
    messageAfter: 'Oauth2: refresh token grant is valid',
  })
  public async validate(
    payload: Required<AccessTokenDto>,
  ): Promise<GrantTypeResult> {
    // Only active clients authenticate (findForIdAndSecret excludes revoked ones)
    const client = await this.clientRepo.findForIdAndSecret(
      payload.client_id as string,
      payload.client_secret as string,
    );
    if (!client) {
      throw new UnprocessableEntityException([
        {
          property: 'credentials',
          constraints: { credentials: 'Client credentials are invalid' },
          children: [],
        },
      ] satisfies ValidationError[]);
    }

    const refreshToken = await this.findRefreshToken(
      payload.refresh_token as string,
    );
    const user = refreshToken?.accessToken.$.user?.$;

    // Unknown, issued to another client or to no user: all the same answer
    if (
      !refreshToken ||
      !user ||
      refreshToken.accessToken.$.client.id !== client.id
    ) {
      throw invalidRefreshToken();
    }
    if (refreshToken.rotated_at) {
      await this.reused(
        refreshToken.accessToken.$.family_id,
        refreshToken.rotated_at,
      );
    } else if (!isExchangeable(refreshToken)) {
      throw invalidRefreshToken();
    }

    return { client, user, refreshToken };
  }

  /**
   * A rotated token presented again: a retry within the grace window passes; later, the family is
   * revoked. The revocation is a native write outside the request transaction (guards run before
   * it), so it stays although the request fails.
   */
  protected async reused(familyId: string, rotatedAt: Date): Promise<void> {
    if (withinReuseGrace(rotatedAt)) {
      return;
    }
    const revoked = await this.accessTokenRepo.revokeFamily(familyId);
    this.logger.warn(
      `Rotated refresh token reused after the grace window: token family ${familyId} revoked (${revoked} access tokens)`,
    );
    throw invalidRefreshToken();
  }

  /** A malformed or wrongly signed token is an invalid grant, not a server error */
  protected async findRefreshToken(token: string) {
    try {
      return await this.authService.findRefreshToken(token);
    } catch {
      return null;
    }
  }
}
