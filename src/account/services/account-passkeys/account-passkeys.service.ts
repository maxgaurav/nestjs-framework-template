import { Injectable, NotFoundException } from '@nestjs/common';
import {
  MfaService,
  PasskeyError,
  PasskeyService,
} from '@nestjs/authentication';
import type { UserEntity } from '../../../databases/entities/user.entity.js';
import { PasskeyRepository } from '../../../repositories/passkey/passkey.repository.js';
import { toPackageUserId } from '../../../auth/helpers/package-user-id/package-user-id.js';
import { invalidField } from '../../../auth/helpers/invalid-field/invalid-field.js';
import { AccountMfaService } from '../account-mfa/account-mfa.service.js';
import type { StorePasskeyDto } from '../../dtos/store-passkey.dto.js';

/** The signed-in user's passkeys */
@Injectable()
export class AccountPasskeysService {
  constructor(
    private readonly passkeys: PasskeyService,
    private readonly passkeyRepo: PasskeyRepository,
    private readonly mfa: MfaService,
    private readonly accountMfa: AccountMfaService,
  ) {}

  public list(user: UserEntity) {
    return this.passkeyRepo.listForUser(user.id);
  }

  public registrationOptions(user: UserEntity) {
    return this.passkeys.registrationOptions({
      id: toPackageUserId(user.id),
      name: user.email,
    });
  }

  /**
   * Saves the new passkey. A user-verified passkey signs in without the MFA step, so with MFA on
   * adding one needs a current code: a token issued before MFA was turned on cannot add a way
   * around it.
   */
  public async store(user: UserEntity, { credential, code }: StorePasskeyDto) {
    if (await this.mfa.isEnrolled(toPackageUserId(user.id))) {
      if (code === undefined) {
        throw invalidField(
          'code',
          'code is required while two-factor authentication is on',
        );
      }
      await this.accountMfa.assertSecondFactor(user, code);
    }
    try {
      const record = await this.passkeys.verifyRegistration(
        toPackageUserId(user.id),
        credential,
      );
      return await this.passkeyRepo.findPasskeyOrFail(record.id);
    } catch (error) {
      if (error instanceof PasskeyError) {
        throw invalidField('credential', 'The passkey was not accepted');
      }
      throw error;
    }
  }

  public async remove(user: UserEntity, passkeyId: string): Promise<void> {
    if (
      !(await this.passkeys.removePasskey(toPackageUserId(user.id), passkeyId))
    ) {
      // Another user's passkey is answered like a missing one
      throw new NotFoundException('Passkey not found');
    }
  }
}
