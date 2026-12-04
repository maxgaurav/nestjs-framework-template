import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { BaseRepository } from '../base/base.repository.js';
import { AccessTokenEntity } from '../../databases/entities/oauth/access-token.entity.js';
import { ClientEntity } from '../../databases/entities/oauth/client.entity.js';
import { UserEntity } from '../../databases/entities/user.entity.js';
import { RandomByteGeneratorService } from '../../common/services/random-byte-generator/random-byte-generator.service.js';

@Injectable()
export class AccessTokenRepository extends BaseRepository<AccessTokenEntity> {
  constructor(
    em: EntityManager,
    private randomByteGenerate: RandomByteGeneratorService,
  ) {
    super(em, AccessTokenEntity);
  }

  /**
   * The token when it is unexpired and its client is not revoked, with its user loaded
   */
  public findForActiveState(id: string) {
    return this.findOneBy(
      {
        id,
        $or: [{ expires_at: null }, { expires_at: { $gte: new Date() } }],
        client: { is_revoked: false },
      },
      { populate: ['user'] },
    );
  }

  /**
   * A new access token for the client and user (none for a client-only token)
   */
  public createFor(
    client: ClientEntity,
    user: UserEntity | null,
    expiresAt: Date | null = null,
  ): AccessTokenEntity {
    return this.create({
      id: this.randomByteGenerate.generateRandomByte(40).toString('hex'),
      client,
      user,
      expires_at: expiresAt,
    });
  }
}
