import { Injectable } from '@nestjs/common';
import { AccessTokenRepository } from '../../../repositories/access-token/access-token.repository.js';
import { RefreshTokenRepository } from '../../../repositories/refresh-token/refresh-token.repository.js';
import { AccessTokenEntity } from '../../../databases/entities/oauth/access-token.entity.js';
import { RefreshTokenEntity } from '../../../databases/entities/oauth/refresh-token.entity.js';
import type { GrantTypeResult } from '../../grant-types/grant-type-implementation.js';
import {
  expiresAfter,
  isExchangeable,
  withinReuseGrace,
} from '../../helpers/token-lifetime/token-lifetime.js';
import { invalidRefreshToken } from '../../grant-types/refresh-token/invalid-refresh-token.js';

export interface TokenPair {
  accessToken: AccessTokenEntity;
  refreshToken: RefreshTokenEntity;
}

/**
 * The token pairs the token endpoint answers with: a fresh pair for a sign-in, a rotated one for
 * a refresh. Lifetimes come from the client (`access_ttl`, `refresh_ttl`; null = never expires).
 * Runs in the request transaction; the pairs are written when it commits.
 */
@Injectable()
export class TokenIssuerService {
  constructor(
    private accessTokenRepo: AccessTokenRepository,
    private refreshTokenRepo: RefreshTokenRepository,
  ) {}

  /** The pair for a grant: rotated for a refresh, otherwise new, starting a token family */
  public forGrant(grant: GrantTypeResult): Promise<TokenPair> {
    return grant.refreshToken
      ? this.refresh(grant.refreshToken)
      : Promise.resolve(this.issue(grant));
  }

  /** A new pair, the first of a new token family */
  public issue({ client, user }: GrantTypeResult): TokenPair {
    const accessToken = this.accessTokenRepo.createFor(
      client,
      user,
      expiresAfter(client.access_ttl),
    );
    const refreshToken = this.refreshTokenRepo.createFor(
      accessToken,
      expiresAfter(client.refresh_ttl),
    );
    return { accessToken, refreshToken };
  }

  /**
   * Rotates a refresh token the grant accepted. The row is locked first, so of two parallel
   * refreshes one rotates and the other, once the first commits, finds the token rotated within
   * the grace window and gets the same successor pair. Reuse after the window never reaches here:
   * the grant revokes the family.
   */
  public async refresh(presented: RefreshTokenEntity): Promise<TokenPair> {
    const refreshToken = await this.refreshTokenRepo.lockForRotation(
      presented.id,
    );

    if (isExchangeable(refreshToken)) {
      const client = refreshToken.accessToken.$.client.$;
      return this.refreshTokenRepo.rotate(
        refreshToken,
        expiresAfter(client.access_ttl),
        expiresAfter(client.refresh_ttl),
      );
    }

    // A retry (lost response, parallel request): the pair it was rotated into, while that pair is
    // itself still unused
    const successor = refreshToken.successor?.$;
    if (
      refreshToken.rotated_at &&
      withinReuseGrace(refreshToken.rotated_at) &&
      successor &&
      isExchangeable(successor)
    ) {
      return { accessToken: successor.accessToken.$, refreshToken: successor };
    }
    throw invalidRefreshToken();
  }
}
