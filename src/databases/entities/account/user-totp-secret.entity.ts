import { BigIntType, type Opt, type Ref } from '@mikro-orm/core';
import { Entity, ManyToOne, Property } from '@mikro-orm/decorators/legacy';
import { TimestampedEntity } from '../timestamped.entity.js';
import { UserEntity } from '../user.entity.js';

/** A user's authenticator app (TOTP); written only through `MfaService`'s store */
@Entity({ tableName: 'user_totp_secrets' })
export class UserTotpSecretEntity extends TimestampedEntity {
  @ManyToOne(() => UserEntity, {
    primary: true,
    ref: true,
    deleteRule: 'cascade',
    foreignKeyName: 'user_totp_secrets_user_id_users_fk',
  })
  user!: Ref<UserEntity>;

  /** Encrypted (AES-256-GCM, `MFA_ENCRYPTION_KEY`) by `MfaService` */
  @Property({ type: 'text', hidden: true })
  secret!: string;

  /** False until the user entered a code from the new authenticator */
  @Property({ type: 'boolean', default: false })
  confirmed: Opt<boolean> = false;

  /** A replacement secret, active once confirmed */
  @Property({ type: 'text', nullable: true, hidden: true })
  pending_secret: string | null = null;

  /** The last accepted 30-second step: each code works once */
  @Property({ type: new BigIntType('number'), nullable: true })
  last_used_step: number | null = null;
}
