import { Injectable } from '@nestjs/common';
import type { RequiredEntityData } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { UserEntity } from '../../databases/entities/user.entity.js';

@Injectable()
export class UserRepository {
  constructor(private readonly em: EntityManager) {}

  /** The user with this id, or null */
  public find(id: number): Promise<UserEntity | null> {
    return this.em.findOne(UserEntity, id);
  }

  /** The user with this id; MikroORM's NotFoundError (a 404) when there is none */
  public findOrFail(id: number): Promise<UserEntity> {
    return this.em.findOneOrFail(UserEntity, id);
  }

  /** A new user, inserted when the scope flushes */
  public create(data: RequiredEntityData<UserEntity>): UserEntity {
    return this.em.create(UserEntity, data);
  }

  public findByEmail(email: string): Promise<UserEntity | null> {
    return this.em.findOne(UserEntity, { email });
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
