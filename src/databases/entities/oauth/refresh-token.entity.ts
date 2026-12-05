import type { Ref } from '@mikro-orm/core';
import {
  Entity,
  ManyToOne,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { TimestampedEntity } from '../timestamped.entity.js';
import { AccessTokenEntity } from './access-token.entity.js';

@Entity({ tableName: 'oauth_refresh_tokens' })
export class RefreshTokenEntity extends TimestampedEntity {
  @PrimaryKey({ type: 'string', length: 100 })
  id!: string;

  @ManyToOne(() => AccessTokenEntity, {
    ref: true,
    deleteRule: 'cascade',
    foreignKeyName:
      'oauth_refresh_tokens_access_token_id_oauth_access_tokens_fk',
    index: 'oauth_refresh_tokens_access_token_id',
  })
  accessToken!: Ref<AccessTokenEntity>;

  @Property({ type: 'datetime', nullable: true })
  expires_at: Date | null = null;

  /** When this token was exchanged for a new pair; it is kept to detect reuse */
  @Property({ type: 'datetime', nullable: true })
  rotated_at: Date | null = null;

  /** The refresh token issued when this one was rotated */
  @ManyToOne(() => RefreshTokenEntity, {
    ref: true,
    nullable: true,
    deleteRule: 'set null',
    foreignKeyName: 'oauth_refresh_tokens_successor_id_oauth_refresh_tokens_fk',
    index: 'oauth_refresh_tokens_successor_id',
  })
  successor: Ref<RefreshTokenEntity> | null = null;
}
