import { Collection } from '@mikro-orm/core';
import {
  Entity,
  Formula,
  OneToMany,
  Property,
} from '@mikro-orm/decorators/legacy';
import { BaseEntity } from './base.entity.js';
import { AccessTokenEntity } from './oauth/access-token.entity.js';

@Entity({ tableName: 'users' })
export class UserEntity extends BaseEntity {
  @Property({ type: 'string', unique: 'users_email_key' })
  email!: string;

  /** Never serialized; null for a user who has not set one */
  @Property({ type: 'string', nullable: true, hidden: true })
  password: string | null = null;

  /**
   * Inverse side, no column. Filter users by their tokens with `$some` / `$none` / `$every`;
   * load it only when needed (`populate: ['accessTokens']`).
   */
  @OneToMany(() => AccessTokenEntity, (token) => token.user)
  accessTokens = new Collection<AccessTokenEntity>(this);

  /**
   * Computed in SQL, only when asked for (`populate: ['access_token_count']`); can be filtered and
   * ordered on. A correlated subquery per row: on a hot list, keep a counter column instead.
   */
  @Formula(
    (_columns, table) =>
      `(select count(*) from oauth_access_tokens t where t.user_id = ${table.alias}.id)`,
    { type: 'integer', lazy: true },
  )
  access_token_count?: number;
}
