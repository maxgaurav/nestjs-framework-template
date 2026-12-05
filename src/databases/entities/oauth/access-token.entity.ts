import type { Opt, Ref } from '@mikro-orm/core';
import {
  Entity,
  ManyToOne,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { TimestampedEntity } from '../timestamped.entity.js';
import { ClientEntity } from './client.entity.js';
import { UserEntity } from '../user.entity.js';

@Entity({ tableName: 'oauth_access_tokens' })
export class AccessTokenEntity extends TimestampedEntity {
  @PrimaryKey({ type: 'string', length: 100 })
  id!: string;

  @ManyToOne(() => ClientEntity, {
    ref: true,
    deleteRule: 'cascade',
    foreignKeyName: 'oauth_access_tokens_client_id_oauth_clients_fk',
    index: 'oauth_access_tokens_client_id',
  })
  client!: Ref<ClientEntity>;

  /** Null for tokens issued to a client alone */
  @ManyToOne(() => UserEntity, {
    ref: true,
    nullable: true,
    deleteRule: 'cascade',
    foreignKeyName: 'oauth_access_tokens_user_id_users_fk',
    index: 'oauth_access_tokens_user_id',
  })
  user: Ref<UserEntity> | null = null;

  @Property({ type: 'datetime', nullable: true })
  expires_at: Date | null = null;

  /** Every pair issued from one sign-in, through its refresh rotations */
  @Property({ type: 'uuid', index: 'oauth_access_tokens_family_id' })
  family_id!: string;

  /** Set when the token was rotated away or its family revoked; it no longer authenticates */
  @Property({ type: 'datetime', nullable: true })
  revoked_at: Date | null = null;

  /** Not used yet (OAuth hardening decision 13) */
  @Property({ type: 'text[]', defaultRaw: `'{}'` })
  scopes: Opt<string[]> = [];
}
