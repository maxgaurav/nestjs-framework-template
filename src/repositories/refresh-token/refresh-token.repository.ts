import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { BaseRepository } from '../base/base.repository.js';
import { RefreshTokenEntity } from '../../databases/entities/oauth/refresh-token.entity.js';
import { AccessTokenEntity } from '../../databases/entities/oauth/access-token.entity.js';
import { AccessTokenRepository } from '../access-token/access-token.repository.js';
import { RandomByteGeneratorService } from '../../common/services/random-byte-generator/random-byte-generator.service.js';

@Injectable()
export class RefreshTokenRepository extends BaseRepository<RefreshTokenEntity> {
  constructor(
    em: EntityManager,
    private randomByteGenerate: RandomByteGeneratorService,
    private accessTokenRepo: AccessTokenRepository,
  ) {
    super(em, RefreshTokenEntity);
  }

  /**
   * The refresh token with its access token, the token's client and user loaded
   */
  public findWithAccessToken(id: string) {
    return this.find(id, {
      populate: ['accessToken.client', 'accessToken.user'],
    });
  }

  /**
   * A new refresh token for the access token
   */
  public createFor(
    accessToken: AccessTokenEntity,
    expiresAt: Date | null = null,
  ): RefreshTokenEntity {
    return this.create({
      id: this.randomByteGenerate.generateRandomByte(40).toString('hex'),
      accessToken,
      expires_at: expiresAt,
    });
  }

  /**
   * Rotates a refresh token: a new access and refresh token pair for the same client and user,
   * and the old access token deleted (its refresh tokens go with it, ON DELETE CASCADE)
   */
  public async rotate(
    refreshToken: RefreshTokenEntity,
    refreshTokenExpiresAt: Date | null = null,
    accessTokenExpiresAt: Date | null = null,
  ): Promise<{
    refreshToken: RefreshTokenEntity;
    accessToken: AccessTokenEntity;
  }> {
    const current = await refreshToken.accessToken.loadOrFail({
      populate: ['client', 'user'],
    });
    const accessToken = this.accessTokenRepo.createFor(
      current.client.getEntity(),
      current.user?.getEntity() ?? null,
      accessTokenExpiresAt,
    );
    const newRefreshToken = this.createFor(accessToken, refreshTokenExpiresAt);
    this.accessTokenRepo.remove(current);
    return { refreshToken: newRefreshToken, accessToken };
  }
}
