import { ConflictException, Injectable } from '@nestjs/common';
import { MfaAlreadyEnrolledError, MfaService } from '@nestjs/authentication';
import type { UserEntity } from '../../../databases/entities/user.entity.js';
import { MfaCodeService } from '../../../auth/services/mfa-code/mfa-code.service.js';
import { toPackageUserId } from '../../../auth/helpers/package-user-id/package-user-id.js';
import { invalidField } from '../../../auth/helpers/invalid-field/invalid-field.js';

/**
 * The signed-in user's authenticator app and recovery codes. Changes that weaken the account
 * (turning MFA off, new recovery codes) need a current second factor, not only the token.
 */
@Injectable()
export class AccountMfaService {
  constructor(
    private readonly mfa: MfaService,
    private readonly mfaCodes: MfaCodeService,
  ) {}

  public async status(user: UserEntity) {
    const id = toPackageUserId(user.id);
    return {
      enabled: await this.mfa.isEnrolled(id),
      recovery_codes_remaining: await this.mfa.remainingRecoveryCodes(id),
    };
  }

  /** A new authenticator, inactive until confirmed; 409 while one is on (turn it off first) */
  public async enroll(user: UserEntity) {
    try {
      return await this.mfa.enroll(toPackageUserId(user.id), user.email);
    } catch (error) {
      if (error instanceof MfaAlreadyEnrolledError) {
        throw new ConflictException(
          'Two-factor authentication is already on: turn it off first to change the authenticator',
        );
      }
      throw error;
    }
  }

  /** Activates the authenticator; the first recovery codes, shown once */
  public async confirm(user: UserEntity, code: string) {
    const id = toPackageUserId(user.id);
    if (!(await this.mfa.confirm(id, code))) {
      throw invalidField('code', 'The code is not valid');
    }
    return { recovery_codes: await this.mfa.generateRecoveryCodes(id) };
  }

  public async disable(user: UserEntity, code: string): Promise<void> {
    await this.assertSecondFactor(user, code);
    await this.mfa.disable(toPackageUserId(user.id));
  }

  public async regenerateRecoveryCodes(user: UserEntity, code: string) {
    await this.assertSecondFactor(user, code);
    return {
      recovery_codes: await this.mfa.generateRecoveryCodes(
        toPackageUserId(user.id),
      ),
    };
  }

  /** A current authenticator or recovery code; also refused while MFA is off */
  public async assertSecondFactor(user: UserEntity, code: string) {
    if (!(await this.mfaCodes.verify(user.id, code))) {
      throw invalidField('code', 'The code is not valid');
    }
  }
}
