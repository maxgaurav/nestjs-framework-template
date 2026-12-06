import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { ClientEntity } from '../../databases/entities/oauth/client.entity.js';
import { RandomByteGeneratorService } from '../../common/services/random-byte-generator/random-byte-generator.service.js';
import { GrantTypes } from '../../auth/grant-types/grant-type-implementation.js';
import { createHash, timingSafeEqual } from 'node:crypto';
import { isUUID } from 'class-validator';
import { DEFAULT_TOKEN_TTL_SECONDS } from '../../auth/helpers/token-lifetime/token-lifetime.js';
import { TokenDelivery } from '../../auth/helpers/token-delivery/token-delivery.js';

export interface ClientRegistration {
  /** Codes are only sent to one of these (exact match) */
  redirectUris?: string[];
  /** No secret; the client must use PKCE */
  isPublic?: boolean;
  /** Stored now, enforced once scopes are used (OAuth hardening decision 13) */
  scopes?: string[];
  /** Access token lifetime in seconds, `null` = never expires; default 30 days */
  accessTtl?: number | null;
  /** Refresh token lifetime in seconds, `null` = never expires; default 30 days */
  refreshTtl?: number | null;
  /** Default `body` */
  tokenDelivery?: TokenDelivery;
  /** Names a cookie client's cookies */
  cookieSlug?: string | null;
  /** Origins a cookie client's requests may come from */
  allowedOrigins?: string[];
  /** Users must pass a second factor to sign in to it; default false */
  requireMfa?: boolean;
  /** A signed-in browser skips the login form; default false */
  allowSilentLogin?: boolean;
}

export interface ClientRegistrationChanges {
  addRedirectUris?: string[];
  removeRedirectUris?: string[];
  addScopes?: string[];
  removeScopes?: string[];
  /** New access token lifetime (`null` = never expires); unchanged when left out */
  accessTtl?: number | null;
  /** New refresh token lifetime (`null` = never expires); unchanged when left out */
  refreshTtl?: number | null;
  /** Unchanged when left out */
  tokenDelivery?: TokenDelivery;
  /** Unchanged when left out; `null` removes it */
  cookieSlug?: string | null;
  addOrigins?: string[];
  removeOrigins?: string[];
  /** Unchanged when left out */
  requireMfa?: boolean;
  /** Unchanged when left out */
  allowSilentLogin?: boolean;
}

/** A new client and its plain secret, which is never stored and only shown once */
export interface CreatedClient {
  client: ClientEntity;
  /** `null` for a public client */
  secret: string | null;
}

/**
 * How a client secret is stored. Secrets are 40 random bytes, so a fast hash is enough: there is
 * nothing to guess, only a leaked database to make useless.
 */
export const hashClientSecret = (secret: string): string =>
  createHash('sha512').update(secret).digest('hex');

/** Constant-time comparison of a presented secret with a stored hash */
export const secretMatches = (secret: string, storedHash: string): boolean => {
  const presented = Buffer.from(hashClientSecret(secret), 'hex');
  const stored = Buffer.from(storedHash, 'hex');
  return (
    presented.length === stored.length && timingSafeEqual(presented, stored)
  );
};

/** `current` plus `add`, minus `remove`, without duplicates, in a stable order */
const applyListChanges = (
  current: string[],
  add: string[] = [],
  remove: string[] = [],
): string[] => {
  const removed = new Set(remove);
  return [...new Set([...current, ...add])].filter(
    (item) => !removed.has(item),
  );
};

@Injectable()
export class ClientRepository {
  constructor(
    private readonly em: EntityManager,
    private randomByeGenerator: RandomByteGeneratorService,
  ) {}

  /** The client with this id (revoked or not), or null */
  public find(id: string): Promise<ClientEntity | null> {
    return this.em.findOne(ClientEntity, id);
  }

  /** The client with this id (revoked or not); MikroORM's NotFoundError (a 404) when there is none */
  public findOrFail(id: string): Promise<ClientEntity> {
    return this.em.findOneOrFail(ClientEntity, id);
  }

  /**
   * Finds an active (not revoked) client for the id and secret.
   * Revoked clients must not authenticate, so they are excluded at the query level. The secret is
   * compared with the stored hash in constant time, never in SQL. Public clients have no secret
   * and never match.
   */
  public async findForIdAndSecret(
    id: string,
    secret: string,
  ): Promise<ClientEntity | null> {
    const client = await this.findActive(id);
    return client?.secret && secretMatches(secret, client.secret)
      ? client
      : null;
  }

  /**
   * The client a token request authenticates as (RFC 6749 §2.3): an active client whose secret
   * matches, or an active public client sending no secret. A confidential client without its
   * secret, or a public client with one, does not authenticate.
   */
  public async findForAuthentication(
    id: string,
    secret: string | null,
  ): Promise<ClientEntity | null> {
    const client = await this.findActive(id);
    if (!client) {
      return null;
    }
    if (client.secret === null) {
      return secret === null ? client : null;
    }
    return secret !== null && secretMatches(secret, client.secret)
      ? client
      : null;
  }

  /** An active (not revoked) client; null for an id that is not a UUID, without a query */
  private findActive(id: string): Promise<ClientEntity | null> {
    return isUUID(id)
      ? this.em.findOne(ClientEntity, { id, is_revoked: false })
      : Promise.resolve(null);
  }

  /**
   * A new oauth client. A public client gets no secret; otherwise only the secret's hash is
   * stored, and the plain secret is returned this once.
   * @param name
   * @param grantType
   * @param options redirect URIs it may receive codes on; whether it is public; scopes
   */
  public createClient(
    name: string,
    grantType: GrantTypes,
    {
      redirectUris = [],
      isPublic = false,
      scopes = [],
      accessTtl = DEFAULT_TOKEN_TTL_SECONDS,
      refreshTtl = DEFAULT_TOKEN_TTL_SECONDS,
      tokenDelivery = TokenDelivery.Body,
      cookieSlug = null,
      allowedOrigins = [],
      requireMfa = false,
      allowSilentLogin = false,
    }: ClientRegistration = {},
  ): CreatedClient {
    const secret = isPublic ? null : this.generateSecret();
    const client = this.em.create(ClientEntity, {
      name,
      secret: secret === null ? null : hashClientSecret(secret),
      grant_type: grantType,
      redirect_uris: applyListChanges([], redirectUris),
      is_public: isPublic,
      scopes: applyListChanges([], scopes),
      access_ttl: accessTtl,
      refresh_ttl: refreshTtl,
      token_delivery: tokenDelivery,
      cookie_slug: cookieSlug,
      allowed_origins: applyListChanges([], allowedOrigins),
      require_mfa: requireMfa,
      allow_silent_login: allowSilentLogin,
    });
    return { client, secret };
  }

  /**
   * Replaces a confidential client's secret; the old one stops working once the scope commits.
   * Returns the new plain secret, which is not stored.
   */
  public rotateSecret(client: ClientEntity): string {
    if (client.is_public) {
      throw new Error('A public client has no secret');
    }
    const secret = this.generateSecret();
    client.secret = hashClientSecret(secret);
    return secret;
  }

  private generateSecret(): string {
    return this.randomByeGenerator.generateRandomByte(40).toString('hex');
  }

  /**
   * Adds and removes registered redirect URIs and scopes (exact strings; duplicates ignored) and
   * sets the token lifetimes given
   */
  public updateRegistration(
    client: ClientEntity,
    changes: ClientRegistrationChanges,
  ): ClientEntity {
    client.redirect_uris = applyListChanges(
      client.redirect_uris,
      changes.addRedirectUris,
      changes.removeRedirectUris,
    );
    client.scopes = applyListChanges(
      client.scopes,
      changes.addScopes,
      changes.removeScopes,
    );
    if (changes.accessTtl !== undefined) {
      client.access_ttl = changes.accessTtl;
    }
    if (changes.refreshTtl !== undefined) {
      client.refresh_ttl = changes.refreshTtl;
    }
    if (changes.tokenDelivery !== undefined) {
      client.token_delivery = changes.tokenDelivery;
    }
    if (changes.cookieSlug !== undefined) {
      client.cookie_slug = changes.cookieSlug;
    }
    client.allowed_origins = applyListChanges(
      client.allowed_origins,
      changes.addOrigins,
      changes.removeOrigins,
    );
    if (changes.requireMfa !== undefined) {
      client.require_mfa = changes.requireMfa;
    }
    if (changes.allowSilentLogin !== undefined) {
      client.allow_silent_login = changes.allowSilentLogin;
    }
    return client;
  }

  /**
   * Other active cookie clients that registered one of these origins or this slug: an origin
   * identifies one cookie client, and a slug names one client's cookies
   */
  public findCookieConflicts(
    origins: string[],
    cookieSlug: string | null,
    exceptId: string | null = null,
  ): Promise<ClientEntity[]> {
    return this.em.find(ClientEntity, {
      token_delivery: TokenDelivery.Cookie,
      is_revoked: false,
      ...(exceptId === null ? {} : { id: { $ne: exceptId } }),
      $or: [
        { allowed_origins: { $overlap: origins } },
        ...(cookieSlug === null ? [] : [{ cookie_slug: cookieSlug }]),
      ],
    });
  }

  /** The active cookie client a request's `Origin` belongs to */
  public findCookieClientForOrigin(
    origin: string,
  ): Promise<ClientEntity | null> {
    return this.em.findOne(ClientEntity, {
      token_delivery: TokenDelivery.Cookie,
      is_revoked: false,
      allowed_origins: { $contains: [origin] },
    });
  }

  /** Every origin of an active cookie client (allowed by CORS) */
  public async cookieClientOrigins(): Promise<string[]> {
    const clients = await this.em.find(ClientEntity, {
      token_delivery: TokenDelivery.Cookie,
      is_revoked: false,
    });
    return [...new Set(clients.flatMap((client) => client.allowed_origins))];
  }

  /** Active clients whose access or refresh tokens never expire, by name */
  public findActiveWithoutExpiry(): Promise<ClientEntity[]> {
    return this.em.find(
      ClientEntity,
      {
        is_revoked: false,
        $or: [{ access_ttl: null }, { refresh_ttl: null }],
      },
      { orderBy: { name: 'asc' } },
    );
  }

  public revoke(client: ClientEntity): ClientEntity {
    client.is_revoked = true;
    return client;
  }
}
