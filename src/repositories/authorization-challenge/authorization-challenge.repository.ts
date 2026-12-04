import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { AuthorizationChallengeModel } from '../../databases/models/oauth/authorization-challenge.model.js';
import { UserModel } from '../../databases/models/user.model.js';
import { ClientModel } from '../../databases/models/oauth/client.model.js';
import { Transaction } from 'sequelize';
import { LoggingDecorator } from '../../common/decorators/logging.decorator.js';
import { TransactionProviderService } from '../../transaction-manager/services/transaction-provider/transaction-provider.service.js';
import { createHash } from 'node:crypto';
import { Buffer } from 'buffer';

/** How long an authorization code can be redeemed; RFC 6749 §4.1.2 recommends 10 minutes at most */
export const AUTHORIZATION_CODE_LIFETIME_MS = 10 * 60 * 1000;

@Injectable()
export class AuthorizationChallengeRepository {
  constructor(
    @InjectModel(AuthorizationChallengeModel)
    public authorizationChallengeModel: typeof AuthorizationChallengeModel,
    protected transactionProvider: TransactionProviderService,
  ) {}

  /**
   * Creates authorization challenge record
   * @param user
   * @param client
   * @param data
   * @param transaction
   */
  @LoggingDecorator({
    messageBefore: 'Creating authorization challenge record',
  })
  public createWithPkceCodeChallenge(
    user: UserModel | number,
    client: ClientModel | string,
    data: Pick<
      AuthorizationChallengeModel,
      'challenge' | 'algorithm' | 'redirect_uri'
    >,
    transaction?: Transaction,
  ): Promise<AuthorizationChallengeModel> {
    return this.authorizationChallengeModel
      .build()
      .setAttributes({
        user_id: typeof user === 'number' ? user : user.id,
        client_id: typeof client === 'string' ? client : client.id,
        expires_at: this.expiresAt(),
        ...data,
      })
      .save({ transaction });
  }

  /**
   * Verify the challenge for code with verifier
   * @param code
   * @param codeVerifier
   */
  @LoggingDecorator({
    messageBefore:
      'Validating challenge stored against code with verifier and returning challenge record if passed',
  })
  public async verifyChallenge(
    code: string,
    codeVerifier: string,
    clientId: string | null = null,
  ): Promise<AuthorizationChallengeModel | false> {
    const result = await this.consumeCode(code);
    // A client id, when the token request names one, must be the client the code was issued to
    if (!result || (clientId !== null && result.client_id !== clientId)) {
      return false;
    }

    return this.compareChallengeAndVerifier(
      result.challenge,
      codeVerifier,
      result.algorithm,
    )
      ? result
      : false;
  }

  public compareChallengeAndVerifier(
    challenge: string,
    verifier: string,
    algorithm: string,
  ): boolean {
    const challengeBuf = Buffer.from(
      challenge.replace(/-/g, '+').replace(/_/g, '/') +
        '=='.slice((challenge.length + 2) % 4),
      'base64',
    );

    // 2. Hash *raw* UTF-8 verifier; do NOT decode
    const hash = createHash(algorithm)
      .update(verifier) // no encoding! raw UTF-8
      .digest();

    return Buffer.compare(challengeBuf, hash) === 0;
  }

  @LoggingDecorator({
    messageBefore:
      'Finding record for code and consuming the challenge record if found by deleting it',
  })
  private async consumeCode(
    code: string,
  ): Promise<AuthorizationChallengeModel | null> {
    return this.transactionProvider.createManaged<AuthorizationChallengeModel | null>(
      async (transaction) => {
        // Unknown or already used (consumed) codes are an invalid grant, not an error
        const challengeRecord = await this.authorizationChallengeModel.findByPk(
          code,
          { transaction, include: [UserModel, ClientModel] },
        );
        await challengeRecord?.destroy({ transaction });
        // An expired code is burned like a used one, and answers the same
        return challengeRecord && !this.isExpired(challengeRecord)
          ? challengeRecord
          : null;
      },
    );
  }

  /**
   * Codes from before expiry was recorded (no expires_at) expire relative to their creation
   * @param challenge
   */
  public isExpired(challenge: AuthorizationChallengeModel): boolean {
    const expiresAt =
      challenge.expires_at ??
      new Date(
        new Date(challenge.created_at).getTime() +
          AUTHORIZATION_CODE_LIFETIME_MS,
      );
    return Date.now() > new Date(expiresAt).getTime();
  }

  protected expiresAt(): Date {
    return new Date(Date.now() + AUTHORIZATION_CODE_LIFETIME_MS);
  }

  /**
   * Creates authorization challenge for authorization grant type
   * @param user
   * @param client
   * @param redirectUri the registered redirect URI the code is sent to
   * @param transaction
   */
  public createForAuthorizationCode(
    user: UserModel | number,
    client: ClientModel | string,
    redirectUri: string,
    transaction?: Transaction,
  ): Promise<AuthorizationChallengeModel> {
    return this.authorizationChallengeModel
      .build()
      .setAttributes({
        user_id: typeof user === 'number' ? user : user.id,
        client_id: typeof client === 'string' ? client : client.id,
        challenge: '',
        algorithm: '',
        redirect_uri: redirectUri,
        expires_at: this.expiresAt(),
      })
      .save({ transaction });
  }

  /**
   * Verifies code with client id provided
   * @param code
   * @param clientId
   */
  @LoggingDecorator({
    messageBefore:
      "Verifying the code's client id with client id provided in as input",
  })
  public async verifyWithClientId(
    code: string,
    clientId: string,
    redirectUri: string | null = null,
  ): Promise<AuthorizationChallengeModel | false> {
    const result = await this.consumeCode(code);
    // A redirect URI, when the token request names one, must be the one the code was issued for
    return result &&
      result.client_id === clientId &&
      (redirectUri === null || result.redirect_uri === redirectUri)
      ? result
      : false;
  }
}
