import { BigIntType, type Ref } from '@mikro-orm/core';
import {
  Entity,
  ManyToOne,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { UserEntity } from '../user.entity.js';

/** One failed MFA code, counted for the lockout */
@Entity({ tableName: 'user_mfa_failures' })
export class UserMfaFailureEntity {
  @PrimaryKey({ type: new BigIntType('number') })
  id!: number;

  @ManyToOne(() => UserEntity, {
    ref: true,
    deleteRule: 'cascade',
    foreignKeyName: 'user_mfa_failures_user_id_users_fk',
    index: 'user_mfa_failures_user_id',
  })
  user!: Ref<UserEntity>;

  @Property({ type: 'datetime' })
  failed_at!: Date;
}
