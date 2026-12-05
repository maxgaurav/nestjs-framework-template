import { Injectable } from '@nestjs/common';
import { ref } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { createHash, randomUUID } from 'node:crypto';
import { BaseRepository } from '../base/base.repository.js';
import { MagicLinkEntity } from '../../databases/entities/account/magic-link.entity.js';
import type { UserEntity } from '../../databases/entities/user.entity.js';

/** Hex SHA-512 of a link's token: the token itself is only in the email */
export const hashMagicLinkToken = (token: string): string =>
  createHash('sha512').update(token).digest('hex');

@Injectable()
export class MagicLinkRepository extends BaseRepository<MagicLinkEntity> {
  constructor(em: EntityManager) {
    super(em, MagicLinkEntity);
  }

  /** A new link for the user (written when the scope flushes); expired links are dropped */
  public async createFor(
    user: UserEntity,
    token: string,
    ttlMs: number,
  ): Promise<MagicLinkEntity> {
    const now = new Date();
    await this.em.nativeDelete(MagicLinkEntity, { expires_at: { $lt: now } });
    return this.create({
      id: randomUUID(),
      token_hash: hashMagicLinkToken(token),
      user: ref(user),
      created_at: now,
      expires_at: new Date(now.getTime() + ttlMs),
    });
  }

  /**
   * Uses the link once: the user it signs in, or null when the id and token do not match, the
   * link expired or it was used already. The delete decides, so two clicks cannot both win.
   */
  public async consume(id: string, token: string): Promise<number | null> {
    const link = await this.em.findOne(
      MagicLinkEntity,
      {
        id,
        token_hash: hashMagicLinkToken(token),
        expires_at: { $gt: new Date() },
      },
      { disableIdentityMap: true },
    );
    if (!link) {
      return null;
    }
    const deleted = await this.em.nativeDelete(MagicLinkEntity, { id });
    return deleted === 1 ? link.user.id : null;
  }
}
