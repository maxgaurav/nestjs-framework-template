import { randomUUID } from 'node:crypto';
import { OptionalProps, type Opt } from '@mikro-orm/core';
import {
  Entity,
  Filter,
  PrimaryKey,
  Property,
} from '@mikro-orm/decorators/legacy';
import { TimestampedEntity } from '../timestamped.entity.js';
import { GrantTypes } from '../../../auth/grant-types/grant-type-implementation.js';
import { TokenDelivery } from '../../../auth/helpers/token-delivery/token-delivery.js';
import { DEFAULT_TOKEN_TTL_SECONDS } from '../../../auth/helpers/token-lifetime/token-lifetime.js';

/**
 * `filters: { active: true }` limits a query to clients that are not revoked. With
 * `default: true` a filter becomes a default scope, applied to every query of the entity unless
 * turned off with `filters: { active: false }` (e.g. soft-deleted rows).
 */
@Filter({ name: 'active', cond: { is_revoked: false } })
@Entity({ tableName: 'oauth_clients' })
export class ClientEntity extends TimestampedEntity {
  // Defaulted, like the `Opt<…>` properties; an enum stays comparable without the Opt brand
  [OptionalProps]?: 'token_delivery';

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

  /** Users must pass a second factor (MFA, or a user-verified passkey) to sign in to this client */
  @Property({ type: 'boolean', default: false })
  require_mfa: Opt<boolean> = false;

  /**
   * A browser already signed in to the authorization server gets the code without the login form
   * (unless the request says `prompt=login`)
   */
  @Property({ type: 'boolean', default: false })
  allow_silent_login: Opt<boolean> = false;

  @Property({ type: 'string' })
  grant_type!: GrantTypes;

  /** Access token lifetime in seconds; null = never expires */
  @Property({
    type: 'integer',
    nullable: true,
    default: DEFAULT_TOKEN_TTL_SECONDS,
  })
  access_ttl: number | null = DEFAULT_TOKEN_TTL_SECONDS;

  /** Refresh token lifetime in seconds; null = never expires */
  @Property({
    type: 'integer',
    nullable: true,
    default: DEFAULT_TOKEN_TTL_SECONDS,
  })
  refresh_ttl: number | null = DEFAULT_TOKEN_TTL_SECONDS;

  /** Codes are only ever sent to one of these, compared as exact strings */
  @Property({ type: 'text[]', defaultRaw: `'{}'` })
  redirect_uris: Opt<string[]> = [];

  /** A public client (SPA, native app) has no secret and must use PKCE */
  @Property({ type: 'boolean', default: false })
  is_public: Opt<boolean> = false;

  /** Not used yet (OAuth hardening decision 13) */
  @Property({ type: 'text[]', defaultRaw: `'{}'` })
  scopes: Opt<string[]> = [];

  /** Where tokens go: the response body, or HttpOnly cookies (SPAs on our subdomains) */
  @Property({ type: 'string', length: 10, default: TokenDelivery.Body })
  token_delivery: TokenDelivery = TokenDelivery.Body;

  /** Names a cookie client's cookies (`__Host-at-<slug>`, `__Secure-rt-<slug>`) */
  @Property({
    type: 'string',
    length: 20,
    nullable: true,
    unique: 'oauth_clients_cookie_slug_unique',
  })
  cookie_slug: string | null = null;

  /** The origins a cookie client's requests may come from (exact `scheme://host[:port]`) */
  @Property({ type: 'text[]', defaultRaw: `'{}'` })
  allowed_origins: Opt<string[]> = [];
}
