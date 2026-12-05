import { randomUUID } from 'node:crypto';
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
   * The token when it is unexpired, not revoked and its client is not revoked, with its user
   * loaded
   */
  public findForActiveState(id: string) {
    return this.findOneBy(
      {
        id,
        $or: [{ expires_at: null }, { expires_at: { $gte: new Date() } }],
        revoked_at: null,
        client: { is_revoked: false },
      },
      { populate: ['user'] },
    );
  }

  /**
   * A new access token for the client and user (none for a client-only token) in a token family:
   * a new sign-in starts one, a refresh continues its token's
   */
  public createFor(
    client: ClientEntity,
    user: UserEntity | null,
    expiresAt: Date | null,
    familyId: string = randomUUID(),
  ): AccessTokenEntity {
    return this.create({
      id: this.randomByteGenerate.generateRandomByte(40).toString('hex'),
      client,
      user,
      expires_at: expiresAt,
      family_id: familyId,
    });
  }

  /** Revokes every access token of a user (signing out everywhere); native, like revokeFamily */
  public revokeAllForUser(userId: number): Promise<number> {
    return this.em.nativeUpdate(
      AccessTokenEntity,
      { user: userId, revoked_at: null },
      { revoked_at: new Date() },
    );
  }

  /**
   * Revokes every access token of a family at once, and with them their refresh tokens (a refresh
   * token is refused once its access token is revoked). A native write: it does not wait for a
   * flush, so it holds even when the request then fails.
   */
  public revokeFamily(familyId: string): Promise<number> {
    return this.em.nativeUpdate(
      AccessTokenEntity,
      { family_id: familyId, revoked_at: null },
      { revoked_at: new Date() },
    );
  }
}
