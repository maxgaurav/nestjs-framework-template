import type { Ref } from '@mikro-orm/core';
import {
  Entity,
  ManyToOne,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { UserEntity } from '../user.entity.js';

/**
 * A sign-in link sent by email from the authorization page. The id is kept in the session of the
 * browser that asked, so the link works only there; the token is in the link, stored hashed.
 */
@Entity({ tableName: 'magic_links' })
export class MagicLinkEntity {
  @PrimaryKey({ type: 'uuid' })
  id!: string;

  /** SHA-512 of the link's token, hex */
  @Property({ type: 'string', length: 128, hidden: true })
  token_hash!: string;

  @ManyToOne(() => UserEntity, {
    ref: true,
    deleteRule: 'cascade',
    foreignKeyName: 'magic_links_user_id_users_fk',
    index: 'magic_links_user_id',
  })
  user!: Ref<UserEntity>;

  @Property({ type: 'datetime' })
  created_at!: Date;

  @Property({ type: 'datetime', index: 'magic_links_expires_at' })
  expires_at!: Date;
}
