import { BigIntType, type Opt, type Ref } from '@mikro-orm/core';
import {
  Entity,
  ManyToOne,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import type { PasskeyAlgorithm } from '@nestjs/authentication';
import { TimestampedEntity } from '../timestamped.entity.js';
import { UserEntity } from '../user.entity.js';

/** A user's passkey (WebAuthn credential) */
@Entity({ tableName: 'user_passkeys' })
export class UserPasskeyEntity extends TimestampedEntity {
  /** The credential id the authenticator chose, base64url */
  @PrimaryKey({ type: 'string' })
  id!: string;

  @ManyToOne(() => UserEntity, {
    ref: true,
    deleteRule: 'cascade',
    foreignKeyName: 'user_passkeys_user_id_users_fk',
    index: 'user_passkeys_user_id',
  })
  user!: Ref<UserEntity>;

  /** The WebAuthn user handle, the same for all of a user's passkeys */
  @Property({ type: 'string' })
  user_handle!: string;

  /** SPKI DER, base64url */
  @Property({ type: 'text' })
  public_key!: string;

  @Property({ type: 'string', length: 10 })
  algorithm!: PasskeyAlgorithm;

  /** The signature counter of the last sign-in; synced passkeys stay at 0 */
  @Property({ type: new BigIntType('number'), default: 0 })
  counter: Opt<number> = 0;

  @Property({ type: 'text[]', defaultRaw: `'{}'` })
  transports: Opt<string[]> = [];

  @Property({ type: 'datetime', nullable: true })
  last_used_at: Date | null = null;
}
