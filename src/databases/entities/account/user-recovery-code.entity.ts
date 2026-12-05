import type { Ref } from '@mikro-orm/core';
import { Entity, ManyToOne, Property } from '@mikro-orm/decorators/legacy';
import { BaseEntity } from '../base.entity.js';
import { UserEntity } from '../user.entity.js';

/** The slow hash of one unused MFA recovery code */
@Entity({ tableName: 'user_recovery_codes' })
export class UserRecoveryCodeEntity extends BaseEntity {
  @ManyToOne(() => UserEntity, {
    ref: true,
    deleteRule: 'cascade',
    foreignKeyName: 'user_recovery_codes_user_id_users_fk',
    index: 'user_recovery_codes_user_id',
  })
  user!: Ref<UserEntity>;

  @Property({ type: 'string', hidden: true })
  hash!: string;
}
