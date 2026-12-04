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
    // The migration made this column wider than the access token id it references
    columnType: 'varchar(255)',
    foreignKeyName:
      'oauth_refresh_tokens_access_token_id_oauth_access_tokens_fk',
    index: 'oauth_refresh_tokens_access_token_id',
  })
  accessToken!: Ref<AccessTokenEntity>;

  @Property({ type: 'datetime', nullable: true })
  expires_at: Date | null = null;
}
