import { randomUUID } from 'node:crypto';
import type { Opt } from '@mikro-orm/core';
import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy';
import { TimestampedEntity } from '../timestamped.entity.js';
import { GrantTypes } from '../../../auth/grant-types/grant-type-implementation.js';

@Entity({ tableName: 'oauth_clients' })
export class ClientEntity extends TimestampedEntity {
  // Generated here, so the id is known before the scope flushes; the column keeps its DB default
  @PrimaryKey({ type: 'uuid', defaultRaw: 'uuid_generate_v4()' })
  id: Opt<string> = randomUUID();

  @Property({ type: 'string' })
  name!: string;

  /** SHA-512 hex of the secret; null for public clients (they authenticate with PKCE) */
  @Property({ type: 'string', length: 128, nullable: true })
  secret: string | null = null;

  @Property({ type: 'boolean', default: false })
  is_revoked: Opt<boolean> = false;

  @Property({ type: 'string' })
  grant_type!: GrantTypes;

  /** Codes are only ever sent to one of these, compared as exact strings */
  @Property({ type: 'text[]', defaultRaw: `'{}'` })
  redirect_uris: Opt<string[]> = [];

  /** A public client (SPA, native app) has no secret and must use PKCE */
  @Property({ type: 'boolean', default: false })
  is_public: Opt<boolean> = false;

  /** Not used yet (OAuth hardening decision 13) */
  @Property({ type: 'text[]', defaultRaw: `'{}'` })
  scopes: Opt<string[]> = [];
}
