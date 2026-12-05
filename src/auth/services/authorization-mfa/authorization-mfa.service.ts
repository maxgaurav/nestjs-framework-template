import { Injectable } from '@nestjs/common';
import { MfaService } from '@nestjs/authentication';
import type { SessionData } from 'express-session';
import { UserRepository } from '../../../repositories/user/user.repository.js';
import { toPackageUserId } from '../../helpers/package-user-id/package-user-id.js';
import { invalidField } from '../../helpers/invalid-field/invalid-field.js';
import {
  AuthorizationSignInService,
  type AuthorizationOutcome,
  type AuthorizationSession,
} from '../authorization-sign-in/authorization-sign-in.service.js';
import { MfaCodeService } from '../mfa-code/mfa-code.service.js';

type PendingMfa = NonNullable<SessionData['authorizationMfa']>;

/**
 * The MFA step of the authorization page, after `PendingMfaGuard`. A user with an authenticator
 * enters a code (or a recovery code); a user without one, signing in to a `require_mfa` client,
 * sets one up on the page first. Codes are checked by `MfaService` (replay protection, lockout).
 */
@Injectable()
export class AuthorizationMfaService {
  constructor(
    private readonly mfa: MfaService,
    private readonly mfaCodes: MfaCodeService,
    private readonly userRepo: UserRepository,
    private readonly signIn: AuthorizationSignInService,
  ) {}

  /** What the page shows: the code form, or the authenticator to set up */
  public async page(
    session: AuthorizationSession,
  ): Promise<{ setup: false } | { setup: true; uri: string; secret: string }> {
    const pending = this.pending(session);
    const userId = toPackageUserId(pending.userId);
    if (await this.mfa.isEnrolled(userId)) {
      return { setup: false };
    }
    // Enrolled once per sign-in: a reload (or a wrong code) keeps the secret already scanned
    if (!pending.setupUri) {
      const user = await this.userRepo.findOrFail(pending.userId);
      pending.setupUri = (await this.mfa.enroll(userId, user.email)).uri;
    }
    return {
      setup: true,
      uri: pending.setupUri,
      secret: new URL(pending.setupUri).searchParams.get('secret') ?? '',
    };
  }

  /** A code from the authenticator, or a recovery code: then the code for the client */
  public async verify(
    session: AuthorizationSession,
    code: string,
  ): Promise<AuthorizationOutcome> {
    const pending = this.pending(session);
    if (!(await this.mfaCodes.verify(pending.userId, code))) {
      throw invalidField('code', 'The code is not valid');
    }
    return this.issue(session, pending);
  }

  /** Confirms the authenticator set up on the page; the new recovery codes, shown once */
  public async confirmSetup(
    session: AuthorizationSession,
    code: string,
  ): Promise<string[]> {
    const pending = this.pending(session);
    const userId = toPackageUserId(pending.userId);
    if (!pending.setupUri || !(await this.mfa.confirm(userId, code))) {
      throw invalidField('code', 'The code is not valid');
    }
    pending.setupUri = undefined;
    pending.verified = true;
    return this.mfa.generateRecoveryCodes(userId);
  }

  /** After the recovery codes were shown: the code for the client */
  public continueAfterSetup(
    session: AuthorizationSession,
  ): Promise<AuthorizationOutcome> {
    const pending = this.pending(session);
    if (!pending.verified) {
      throw invalidField('code', 'Set up the authenticator first');
    }
    return this.issue(session, pending);
  }

  private async issue(session: AuthorizationSession, pending: PendingMfa) {
    const user = await this.userRepo.findOrFail(pending.userId);
    return this.signIn.issueCode(user, pending.authorization, session, {
      secondFactor: true,
    });
  }

  /** Set: PendingMfaGuard ran */
  private pending(session: AuthorizationSession): PendingMfa {
    const pending = session.authorizationMfa;
    if (!pending) {
      throw new Error('PendingMfaGuard must run before the MFA step');
    }
    return pending;
  }
}
