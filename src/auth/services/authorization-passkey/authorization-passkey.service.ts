import { Injectable } from '@nestjs/common';
import {
  PasskeyService,
  type PasskeyAuthenticationOptions,
  type PasskeyAuthenticationResponse,
} from '@nestjs/authentication';
import type { Request } from 'express';
import { UserRepository } from '../../../repositories/user/user.repository.js';
import { fromPackageUserId } from '../../helpers/package-user-id/package-user-id.js';
import { invalidField } from '../../helpers/invalid-field/invalid-field.js';
import { SignInExpiredError } from '../../errors/sign-in-expired/sign-in-expired.error.js';
import {
  AuthorizationSignInService,
  type AuthorizationOutcome,
  type AuthorizationSession,
} from '../authorization-sign-in/authorization-sign-in.service.js';

/**
 * "Sign in with a passkey" on the authorization page. The browser asks for options, the
 * authenticator signs them, and `PasskeyService.verifyAuthentication` says whose passkey it is.
 * The challenge is bound to the browser (`__Host-passkey_tx`), so both calls run in handlers.
 * A user-verified passkey (PIN or biometrics on the device) counts as two factors.
 */
@Injectable()
export class AuthorizationPasskeyService {
  constructor(
    private readonly passkeys: PasskeyService,
    private readonly userRepo: UserRepository,
    private readonly signIn: AuthorizationSignInService,
  ) {}

  /** The options for `navigator.credentials.get()`: any passkey the browser holds for the site */
  public options(
    session: AuthorizationSession,
  ): Promise<PasskeyAuthenticationOptions> {
    if (!session.authorizationRequest) {
      throw new SignInExpiredError();
    }
    return this.passkeys.authenticationOptions();
  }

  public async verify(
    session: AuthorizationSession,
    request: Request,
    credential: string,
  ): Promise<AuthorizationOutcome> {
    const authorization = session.authorizationRequest?.request;
    if (!authorization) {
      throw new SignInExpiredError();
    }
    const verified = await this.passkeys.verifyAuthentication(
      JSON.parse(credential) as PasskeyAuthenticationResponse,
      { request },
    );
    if (!verified) {
      throw invalidField('credential', 'This passkey was not accepted');
    }
    const user = await this.userRepo.findOrFail(
      fromPackageUserId(verified.userId),
    );
    return this.signIn.signedIn(user, authorization, session, {
      secondFactor: verified.userVerified,
    });
  }
}
