import { Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from '../auth/auth.service.js';
import { TokenCookiesService } from '../token-cookies/token-cookies.service.js';
import { AccessTokenRepository } from '../../../repositories/access-token/access-token.repository.js';
import type { GrantTypeResult } from '../../grant-types/grant-type-implementation.js';
import type { TokenPair } from '../token-issuer/token-issuer.service.js';
import { TokenDelivery } from '../../helpers/token-delivery/token-delivery.js';
import type { ClientEntity } from '../../../databases/entities/oauth/client.entity.js';

/** The token response for a body client (RFC 6749 §5.1) */
export interface BearerTokenResult {
  access_token: string;
  token_type: 'Bearer';
  /** Seconds until the access token expires; left out when it never does */
  expires_in?: number;
  refresh_token: string;
  /** The access token's expiry as a date; `null` when it never expires */
  expires_at: Date | string | null;
  /** Same as `token_type` */
  type: 'Bearer';
}

/** The token response for a cookie client: the tokens are in its cookies, not here */
export interface CookieTokenResult {
  token_type: 'Bearer';
  expires_in?: number;
}

/**
 * Answers a token request with the issued pair: in the body, or for a cookie client in its
 * HttpOnly cookies. A new sign-in of a cookie client revokes the token family its existing
 * cookie pointed to, so a browser holds one session per client.
 */
@Injectable()
export class TokenResponseService {
  constructor(
    private readonly authService: AuthService,
    private readonly tokenCookies: TokenCookiesService,
    private readonly accessTokenRepo: AccessTokenRepository,
  ) {}

  public async respond(
    grant: GrantTypeResult,
    { accessToken, refreshToken }: TokenPair,
    request: Request,
    response: Response,
  ): Promise<BearerTokenResult | CookieTokenResult> {
    const signedAccess = await this.authService.createBearerToken(accessToken);
    const signedRefresh =
      await this.authService.createBearerToken(refreshToken);
    const expiresAt = accessToken.expires_at;
    const expiresIn =
      expiresAt === null
        ? {}
        : {
            expires_in: Math.max(
              0,
              Math.round((expiresAt.getTime() - Date.now()) / 1000),
            ),
          };

    if (grant.client.token_delivery !== TokenDelivery.Cookie) {
      return {
        access_token: signedAccess,
        token_type: 'Bearer',
        ...expiresIn,
        refresh_token: signedRefresh,
        expires_at: expiresAt,
        type: 'Bearer',
      };
    }

    if (!grant.refreshToken) {
      await this.revokeCookieSession(request, grant.client);
    }
    this.tokenCookies.set(response, grant.client, {
      accessToken: signedAccess,
      accessExpiresAt: expiresAt,
      refreshToken: signedRefresh,
      refreshExpiresAt: refreshToken.expires_at,
    });
    return { token_type: 'Bearer', ...expiresIn };
  }

  /** The token family behind the browser's current cookie for this client, if any */
  private async revokeCookieSession(request: Request, client: ClientEntity) {
    const current = this.tokenCookies.accessToken(request, client);
    if (current === null) {
      return;
    }
    const accessToken = await this.authService
      .findActiveAccessToken(current)
      .catch(() => null);
    if (accessToken && accessToken.client.id === client.id) {
      await this.accessTokenRepo.revokeFamily(accessToken.family_id);
    }
  }
}
