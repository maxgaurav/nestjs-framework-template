import { Injectable } from '@nestjs/common';
import { MfaService } from '@nestjs/authentication';
import type { Session, SessionData } from 'express-session';
import { ClientRepository } from '../../../repositories/client/client.repository.js';
import { TransactionProviderService } from '../../../transaction-manager/services/transaction-provider/transaction-provider.service.js';
import { AuthorizationCompletionService } from '../authorization-completion/authorization-completion.service.js';
import { toPackageUserId } from '../../helpers/package-user-id/package-user-id.js';
import type { UserEntity } from '../../../databases/entities/user.entity.js';
import type { AuthorizationDto } from '../../dtos/authorization.dto.js';
import type { AuthorizationChallengeEntity } from '../../../databases/entities/oauth/authorization-challenge.entity.js';

/** How long a user who passed the first factor may take over the second */
export const MFA_STEP_TTL_MS = 10 * 60 * 1000;

/** What a sign-in step on the authorization page ends with */
export type AuthorizationOutcome =
  | {
      kind: 'code';
      challenge: AuthorizationChallengeEntity;
      user: UserEntity;
      /** The client's opaque `state`, returned unchanged */
      state: string | undefined;
    }
  | { kind: 'mfa' };

export type AuthorizationSession = Session & Partial<SessionData>;

/**
 * Where every sign-in method on the authorization page ends: after the first factor (password,
 * passkey, later Google or a magic link) the second one is asked for when the user has an
 * authenticator or the client requires MFA; then `AuthorizationCompletionService` issues the
 * code.
 */
@Injectable()
export class AuthorizationSignInService {
  constructor(
    private readonly mfa: MfaService,
    private readonly clientRepo: ClientRepository,
    private readonly completion: AuthorizationCompletionService,
    private readonly transactions: TransactionProviderService,
  ) {}

  /**
   * @param secondFactor the first factor was two factors already (a user-verified passkey)
   */
  public async signedIn(
    user: UserEntity,
    authorization: AuthorizationDto,
    session: AuthorizationSession,
    { secondFactor }: { secondFactor: boolean },
  ): Promise<AuthorizationOutcome> {
    if (!secondFactor && (await this.requiresMfa(user, authorization))) {
      session.authorizationMfa = {
        userId: user.id,
        authorization,
        createdAt: Date.now(),
      };
      return { kind: 'mfa' };
    }
    return this.issueCode(user, authorization, session);
  }

  public async requiresMfa(
    user: UserEntity,
    authorization: AuthorizationDto,
  ): Promise<boolean> {
    const client = await this.clientRepo.find(authorization.client_id);
    return (
      client?.require_mfa === true ||
      this.mfa.isEnrolled(toPackageUserId(user.id))
    );
  }

  /** Issues the code (committed before the redirect) and ends the sign-in's session state */
  public async issueCode(
    user: UserEntity,
    authorization: AuthorizationDto,
    session: AuthorizationSession,
  ): Promise<AuthorizationOutcome> {
    const challenge = await this.transactions.createManaged(() =>
      Promise.resolve(this.completion.complete(user, authorization)),
    );
    session.authorizationRequest = undefined;
    session.authorizationMfa = undefined;
    return {
      kind: 'code',
      challenge,
      user,
      state:
        typeof authorization.state === 'string'
          ? authorization.state
          : undefined,
    };
  }
}
