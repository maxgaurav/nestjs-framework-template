import type { Ref } from '@mikro-orm/core';
import {
  Entity,
  ManyToOne,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { UserEntity } from '../user.entity.js';

/** A WebAuthn challenge handed to a browser and not answered yet; consumed once */
@Entity({ tableName: 'passkey_challenges' })
export class PasskeyChallengeEntity {
  /** SHA-256 of the challenge, base64url */
  @PrimaryKey({ type: 'string' })
  id!: string;

  @Property({ type: 'string', length: 20 })
  type!: 'registration' | 'authentication';

  /** The user a registration is for, or an authentication is restricted to */
  @ManyToOne(() => UserEntity, {
    ref: true,
    nullable: true,
    deleteRule: 'cascade',
    foreignKeyName: 'passkey_challenges_user_id_users_fk',
    index: 'passkey_challenges_user_id',
  })
  user: Ref<UserEntity> | null = null;

  @Property({ type: 'string', nullable: true })
  user_handle: string | null = null;

  @Property({ type: 'datetime' })
  created_at!: Date;

  @Property({ type: 'datetime', index: 'passkey_challenges_expires_at' })
  expires_at!: Date;
}
