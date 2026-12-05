import { Injectable } from '@nestjs/common';
import {
  AuthenticationStorage,
  type MfaStore,
  type TotpRecord,
} from '@nestjs/authentication';
import { MfaRepository } from '../../../repositories/mfa/mfa.repository.js';
import { fromPackageUserId } from '../../helpers/package-user-id/package-user-id.js';

/**
 * `MfaService`'s storage, on our database through `MfaRepository`. Registered with the package
 * when constructed (before its registry locks at module init).
 */
@Injectable()
export class DatabaseMfaStore implements MfaStore {
  constructor(
    private readonly mfaRepo: MfaRepository,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ mfa: this });
  }

  async getTotp(userId: string): Promise<TotpRecord | undefined> {
    const state = await this.mfaRepo.totpOf(fromPackageUserId(userId));
    if (!state) {
      return undefined;
    }
    // Optional fields come back absent, never null (the store contract)
    return {
      secret: state.secret,
      confirmed: state.confirmed,
      ...(state.pendingSecret !== null && {
        pendingSecret: state.pendingSecret,
      }),
      ...(state.lastUsedStep !== null && { lastUsedStep: state.lastUsedStep }),
    };
  }

  async saveTotp(userId: string, record: TotpRecord | null): Promise<void> {
    const id = fromPackageUserId(userId);
    if (record === null) {
      await this.mfaRepo.deleteTotp(id);
      return;
    }
    await this.mfaRepo.saveTotp(id, {
      secret: record.secret,
      confirmed: record.confirmed,
      pendingSecret: record.pendingSecret ?? null,
      lastUsedStep: record.lastUsedStep ?? null,
    });
  }

  claimTotpStep(userId: string, step: number): Promise<boolean> {
    return this.mfaRepo.claimTotpStep(fromPackageUserId(userId), step);
  }

  saveRecoveryCodes(userId: string, hashes: string[]): Promise<void> {
    return this.mfaRepo.replaceRecoveryCodes(fromPackageUserId(userId), hashes);
  }

  consumeRecoveryCode(userId: string, hash: string): Promise<boolean> {
    return this.mfaRepo.consumeRecoveryCode(fromPackageUserId(userId), hash);
  }

  countRecoveryCodes(userId: string): Promise<number> {
    return this.mfaRepo.countRecoveryCodes(fromPackageUserId(userId));
  }

  recordMfaFailure(
    userId: string,
    windowMs: number,
    now: number,
  ): Promise<number> {
    return this.mfaRepo.recordFailure(fromPackageUserId(userId), windowMs, now);
  }

  countMfaFailures(
    userId: string,
    windowMs: number,
    now: number,
  ): Promise<number> {
    return this.mfaRepo.countFailures(fromPackageUserId(userId), windowMs, now);
  }

  clearMfaFailures(userId: string): Promise<void> {
    return this.mfaRepo.clearFailures(fromPackageUserId(userId));
  }
}
