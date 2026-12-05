import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { BaseRepository } from '../base/base.repository.js';
import { ClientEntity } from '../../databases/entities/oauth/client.entity.js';
import { RandomByteGeneratorService } from '../../common/services/random-byte-generator/random-byte-generator.service.js';
import { GrantTypes } from '../../auth/grant-types/grant-type-implementation.js';
import { createHash, timingSafeEqual } from 'node:crypto';
import { isUUID } from 'class-validator';
import { DEFAULT_TOKEN_TTL_SECONDS } from '../../auth/helpers/token-lifetime/token-lifetime.js';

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
export class ClientRepository extends BaseRepository<ClientEntity> {
  constructor(
    em: EntityManager,
    private randomByeGenerator: RandomByteGeneratorService,
  ) {
    super(em, ClientEntity);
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
      ? this.findOneBy({ id, is_revoked: false })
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
    }: ClientRegistration = {},
  ): CreatedClient {
    const secret = isPublic ? null : this.generateSecret();
    const client = this.create({
      name,
      secret: secret === null ? null : hashClientSecret(secret),
      grant_type: grantType,
      redirect_uris: applyListChanges([], redirectUris),
      is_public: isPublic,
      scopes: applyListChanges([], scopes),
      access_ttl: accessTtl,
      refresh_ttl: refreshTtl,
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
    return client;
  }

  /** Active clients whose access or refresh tokens never expire, by name */
  public findActiveWithoutExpiry(): Promise<ClientEntity[]> {
    return this.findBy(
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
