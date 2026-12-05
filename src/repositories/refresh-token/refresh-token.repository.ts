import { Injectable } from '@nestjs/common';
import { EntityManager, LockMode, ref } from '@mikro-orm/postgresql';
import type { Loaded } from '@mikro-orm/postgresql';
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
    expiresAt: Date | null,
  ): RefreshTokenEntity {
    return this.create({
      id: this.randomByteGenerate.generateRandomByte(40).toString('hex'),
      accessToken,
      expires_at: expiresAt,
    });
  }

  /**
   * The refresh token row locked for update (`SELECT … FOR UPDATE`), read fresh from the
   * database, with its access token, client, user and successor loaded. A parallel rotation of the
   * same token waits for this transaction to end, then sees it rotated. Needs a transaction.
   */
  public async lockForRotation(id: string) {
    // Locked alone: PostgreSQL refuses FOR UPDATE on the nullable side of the outer joins a
    // populate would add
    const refreshToken = await this.em.findOneOrFail(RefreshTokenEntity, id, {
      lockMode: LockMode.PESSIMISTIC_WRITE,
      refresh: true,
    });
    return this.em.populate(refreshToken, [
      'accessToken.client',
      'accessToken.user',
      'successor.accessToken',
    ]);
  }

  /**
   * Rotates a refresh token: a new access and refresh token pair in the same family, for the same
   * client and user. The old refresh token is kept, marked rotated with its successor (to answer
   * a retry and detect reuse), and its access token revoked.
   */
  public rotate(
    refreshToken: Loaded<
      RefreshTokenEntity,
      'accessToken.client' | 'accessToken.user'
    >,
    accessTokenExpiresAt: Date | null,
    refreshTokenExpiresAt: Date | null,
  ): {
    refreshToken: RefreshTokenEntity;
    accessToken: AccessTokenEntity;
  } {
    const current = refreshToken.accessToken.$;
    const accessToken = this.accessTokenRepo.createFor(
      current.client.$,
      current.user?.$ ?? null,
      accessTokenExpiresAt,
      current.family_id,
    );
    const successor = this.createFor(accessToken, refreshTokenExpiresAt);

    const now = new Date();
    refreshToken.rotated_at = now;
    refreshToken.successor = ref(successor);
    current.revoked_at = now;
    return { refreshToken: successor, accessToken };
  }
}
