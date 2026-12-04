import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { BaseRepository } from '../base/base.repository.js';
import { AuthorizationChallengeEntity } from '../../databases/entities/oauth/authorization-challenge.entity.js';
import { UserEntity } from '../../databases/entities/user.entity.js';
import type { Loaded } from '@mikro-orm/core';
import { LoggingDecorator } from '../../common/decorators/logging.decorator.js';
import { TransactionProviderService } from '../../transaction-manager/services/transaction-provider/transaction-provider.service.js';

/** How long an authorization code can be redeemed; RFC 6749 §4.1.2 recommends 10 minutes at most */
export const AUTHORIZATION_CODE_LIFETIME_MS = 10 * 60 * 1000;

/** A redeemed code with the user and client it was issued for */
export type ConsumedCode = Loaded<
  AuthorizationChallengeEntity,
  'user' | 'client'
>;

@Injectable()
export class AuthorizationChallengeRepository extends BaseRepository<AuthorizationChallengeEntity> {
  constructor(
    em: EntityManager,
    protected transactionProvider: TransactionProviderService,
  ) {
    super(em, AuthorizationChallengeEntity);
  }

  /**
   * A code for the PKCE grant, bound to the challenge and redirect URI
   */
  @LoggingDecorator({
    messageBefore: 'Creating authorization challenge record',
  })
  public createWithPkceCodeChallenge(
    user: UserEntity,
    clientId: string,
    data: Pick<
      AuthorizationChallengeEntity,
      'challenge' | 'algorithm' | 'redirect_uri'
    >,
  ): AuthorizationChallengeEntity {
    return this.create({
      user,
      client: clientId,
      expires_at: this.expiresAt(),
      ...data,
    });
  }

  /**
   * A code for the authorization-code grant, bound to the redirect URI it is sent to
   */
  public createForAuthorizationCode(
    user: UserEntity,
    clientId: string,
    redirectUri: string,
  ): AuthorizationChallengeEntity {
    return this.create({
      user,
      client: clientId,
      challenge: '',
      algorithm: '',
      redirect_uri: redirectUri,
      expires_at: this.expiresAt(),
    });
  }

  /**
   * Redeems a code: deletes it and returns it with its user and client, or null when it is
   * unknown, already used or expired (an expired code is burned like a used one)
   */
  @LoggingDecorator({
    messageBefore:
      'Finding record for code and consuming the challenge record if found by deleting it',
  })
  public consumeCode(code: string): Promise<ConsumedCode | null> {
    return this.transactionProvider.createManaged(async () => {
      const challenge = await this.find(code, {
        populate: ['user', 'client'],
      });
      if (!challenge) {
        return null;
      }
      this.remove(challenge);
      return this.isExpired(challenge) ? null : challenge;
    });
  }

  /**
   * Codes from before expiry was recorded (no expires_at) expire relative to their creation
   */
  public isExpired(challenge: AuthorizationChallengeEntity): boolean {
    const expiresAt =
      challenge.expires_at ??
      new Date(challenge.created_at.getTime() + AUTHORIZATION_CODE_LIFETIME_MS);
    return Date.now() > expiresAt.getTime();
  }

  protected expiresAt(): Date {
    return new Date(Date.now() + AUTHORIZATION_CODE_LIFETIME_MS);
  }
}
