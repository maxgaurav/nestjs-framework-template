import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { BaseRepository } from '../base/base.repository.js';
import { UserEntity } from '../../databases/entities/user.entity.js';

@Injectable()
export class UserRepository extends BaseRepository<UserEntity> {
  constructor(em: EntityManager) {
    super(em, UserEntity);
  }

  public findByEmail(email: string): Promise<UserEntity | null> {
    return this.findOneBy({ email });
  }

  public findByEmailOrFail(email: string): Promise<UserEntity> {
    return this.em.findOneOrFail(UserEntity, { email });
  }

  /**
   * Stores a new password hash (already hashed by HashEncryptService)
   */
  public updatePassword(user: UserEntity, passwordHash: string): UserEntity {
    user.password = passwordHash;
    return user;
  }
}
