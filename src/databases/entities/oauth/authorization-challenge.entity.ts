import { randomUUID } from 'node:crypto';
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

/**
 * An authorization code (the id) issued to a signed-in user for a client
 */
@Entity({ tableName: 'oauth_authorization_challenges' })
export class AuthorizationChallengeEntity extends TimestampedEntity {
  // Generated here, so the id is known before the scope flushes; the column keeps its DB default
  @PrimaryKey({ type: 'uuid', defaultRaw: 'uuid_generate_v4()' })
  id: Opt<string> = randomUUID();

  @ManyToOne(() => UserEntity, {
    ref: true,
    deleteRule: 'cascade',
    foreignKeyName: 'oauth_authorization_challenges_user_id_users_fk',
    index: 'oauth_authorization_challenges_user_id',
  })
  user!: Ref<UserEntity>;

  @ManyToOne(() => ClientEntity, {
    ref: true,
    deleteRule: 'cascade',
    foreignKeyName: 'oauth_authorization_challenges_client_id_oauth_clients_fk',
    index: 'oauth_authorization_challenges_client_id',
  })
  client!: Ref<ClientEntity>;

  /** The PKCE code challenge; empty for the authorization-code grant */
  @Property({ type: 'text' })
  challenge!: string;

  @Property({ type: 'string' })
  algorithm!: string;

  /** The redirect URI the code was issued for; a token request naming another one is refused */
  @Property({ type: 'text', default: '' })
  redirect_uri!: string;

  @Property({ type: 'datetime', nullable: true })
  expires_at: Date | null = null;

  /** Not used yet (OAuth hardening decision 13) */
  @Property({ type: 'text[]', defaultRaw: `'{}'` })
  scopes: Opt<string[]> = [];
}
