import { Injectable } from '@nestjs/common';
import { MfaService } from '@nestjs/authentication';
import { toPackageUserId } from '../../helpers/package-user-id/package-user-id.js';

/** Six digits: a code from the authenticator app; anything else is tried as a recovery code */
const TOTP_CODE = /^\d{6}$/;

/** Checks a second factor typed by the user: an authenticator code or a recovery code */
@Injectable()
export class MfaCodeService {
  constructor(private readonly mfa: MfaService) {}

  public verify(userId: number, code: string): Promise<boolean> {
    const trimmed = code.trim();
    const id = toPackageUserId(userId);
    return TOTP_CODE.test(trimmed)
      ? this.mfa.verifyTotp(id, trimmed)
      : this.mfa.verifyRecoveryCode(id, trimmed);
  }
}
