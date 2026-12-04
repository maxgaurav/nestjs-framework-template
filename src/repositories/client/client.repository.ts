import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { ClientModel } from '../../databases/models/oauth/client.model.js';
import { Transaction } from 'sequelize';
import { RandomByteGeneratorService } from '../../common/services/random-byte-generator/random-byte-generator.service.js';
import { GrantTypes } from '../../auth/grant-types/grant-type-implementation.js';
import { createHash, timingSafeEqual } from 'node:crypto';

export interface ClientRegistration {
  /** Codes are only sent to one of these (exact match) */
  redirectUris?: string[];
  /** No secret; the client must use PKCE */
  isPublic?: boolean;
  /** Stored now, enforced once scopes are used (OAuth hardening decision 13) */
  scopes?: string[];
}

export interface ClientRegistrationChanges {
  addRedirectUris?: string[];
  removeRedirectUris?: string[];
  addScopes?: string[];
  removeScopes?: string[];
}

/** A new client and its plain secret, which is never stored and only shown once */
export interface CreatedClient {
  client: ClientModel;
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
const secretMatches = (secret: string, storedHash: string): boolean => {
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
    @InjectModel(ClientModel) public clientModel: typeof ClientModel,
    private randomByeGenerator: RandomByteGeneratorService,
  ) {}

  /**
   * Finds client by id or fails
   * @param id
   * @param transaction
   */
  public findOrFail(
    id: string,
    transaction?: Transaction,
  ): Promise<ClientModel> {
    return this.clientModel.findByPk(id, { transaction, rejectOnEmpty: true });
  }

  /**
   * Finds client by id or returns null
   * @param id
   * @param transaction
   */
  public async find(
    id: string,
    transaction?: Transaction,
  ): Promise<ClientModel | null> {
    const result = await this.clientModel.findByPk(id, { transaction });
    return result || null;
  }

  /**
   * Finds an active (not revoked) client for the id and secret.
   * Revoked clients must not authenticate, so they are excluded at the query level. The secret is
   * compared with the stored hash in constant time, never in SQL. Public clients have no secret
   * and never match.
   * @param id
   * @param secret
   * @param transaction
   */
  public async findForIdAndSecret(
    id: string,
    secret: string,
    transaction?: Transaction,
  ): Promise<ClientModel | null> {
    const client = await this.clientModel.findOne({
      where: { id, is_revoked: false },
      transaction,
    });
    return client?.secret && secretMatches(secret, client.secret)
      ? client
      : null;
  }

  /**
   * Generates new oauth client. A public client gets no secret; otherwise only the secret's hash
   * is stored, and the plain secret is returned this once.
   * @param name
   * @param grantType
   * @param options redirect URIs it may receive codes on; whether it is public; scopes
   * @param transaction
   */
  public async create(
    name: string,
    grantType: GrantTypes,
    {
      redirectUris = [],
      isPublic = false,
      scopes = [],
    }: ClientRegistration = {},
    transaction?: Transaction,
  ): Promise<CreatedClient> {
    const secret = isPublic ? null : this.generateSecret();
    const client = await this.clientModel
      .build()
      .setAttributes({
        name,
        secret: secret === null ? null : hashClientSecret(secret),
        grant_type: grantType,
        redirect_uris: applyListChanges([], redirectUris),
        is_public: isPublic,
        scopes: applyListChanges([], scopes),
      })
      .save({ transaction });
    return { client, secret };
  }

  /**
   * Replaces a confidential client's secret; the old one stops working at once.
   * Returns the new plain secret, which is not stored.
   * @param client
   * @param transaction
   */
  public async rotateSecret(
    client: ClientModel,
    transaction?: Transaction,
  ): Promise<string> {
    if (client.is_public) {
      throw new Error('A public client has no secret');
    }
    const secret = this.generateSecret();
    await client
      .setAttributes({ secret: hashClientSecret(secret) })
      .save({ transaction });
    return secret;
  }

  private generateSecret(): string {
    return this.randomByeGenerator.generateRandomByte(40).toString('hex');
  }

  /**
   * Adds and removes registered redirect URIs and scopes (exact strings; duplicates ignored)
   * @param client
   * @param changes
   * @param transaction
   */
  public updateRegistration(
    client: ClientModel,
    changes: ClientRegistrationChanges,
    transaction?: Transaction,
  ): Promise<ClientModel> {
    return client
      .setAttributes({
        redirect_uris: applyListChanges(
          client.redirect_uris,
          changes.addRedirectUris,
          changes.removeRedirectUris,
        ),
        scopes: applyListChanges(
          client.scopes,
          changes.addScopes,
          changes.removeScopes,
        ),
      })
      .save({ transaction });
  }

  /**
   * Revokes the client
   *
   * @param client
   * @param transaction
   */
  public revoke(
    client: ClientModel,
    transaction?: Transaction,
  ): Promise<ClientModel> {
    return client.setAttributes({ is_revoked: true }).save({ transaction });
  }
}
