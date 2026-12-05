import { Injectable } from '@nestjs/common';
import {
  AuthenticationStorage,
  type PasskeyChallengeRecord,
  type PasskeyRecord,
  type PasskeyStore,
} from '@nestjs/authentication';
import {
  PasskeyRepository,
  type PasskeyRow,
} from '../../../repositories/passkey/passkey.repository.js';
import {
  fromPackageUserId,
  toPackageUserId,
} from '../../helpers/package-user-id/package-user-id.js';

const toRecord = (row: PasskeyRow): PasskeyRecord => ({
  id: row.id,
  userId: toPackageUserId(row.userId),
  userHandle: row.userHandle,
  publicKey: row.publicKey,
  algorithm: row.algorithm,
  counter: row.counter,
  ...(row.transports.length > 0 && { transports: row.transports }),
  createdAt: row.createdAt,
  ...(row.lastUsedAt !== null && { lastUsedAt: row.lastUsedAt }),
});

/** `PasskeyService`'s storage, on our database through `PasskeyRepository` */
@Injectable()
export class DatabasePasskeyStore implements PasskeyStore {
  constructor(
    private readonly passkeyRepo: PasskeyRepository,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ passkeys: this });
  }

  savePasskeyChallenge(record: PasskeyChallengeRecord): Promise<void> {
    return this.passkeyRepo.saveChallenge({
      id: record.id,
      type: record.type,
      userId:
        record.userId === undefined ? null : fromPackageUserId(record.userId),
      userHandle: record.userHandle ?? null,
      createdAt: record.createdAt,
      expiresAt: record.expiresAt,
    });
  }

  async consumePasskeyChallenge(
    id: string,
  ): Promise<PasskeyChallengeRecord | undefined> {
    const row = await this.passkeyRepo.consumeChallenge(id);
    if (!row) {
      return undefined;
    }
    return {
      id: row.id,
      type: row.type,
      ...(row.userId !== null && { userId: toPackageUserId(row.userId) }),
      ...(row.userHandle !== null && { userHandle: row.userHandle }),
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
    };
  }

  savePasskey(record: PasskeyRecord): Promise<void> {
    return this.passkeyRepo.insertPasskey({
      id: record.id,
      userId: fromPackageUserId(record.userId),
      userHandle: record.userHandle,
      publicKey: record.publicKey,
      algorithm: record.algorithm,
      counter: record.counter,
      transports: record.transports ?? [],
      createdAt: record.createdAt,
      lastUsedAt: record.lastUsedAt ?? null,
    });
  }

  async getPasskey(id: string): Promise<PasskeyRecord | undefined> {
    const row = await this.passkeyRepo.passkeyRow(id);
    return row ? toRecord(row) : undefined;
  }

  async listUserPasskeys(userId: string): Promise<PasskeyRecord[]> {
    const rows = await this.passkeyRepo.passkeyRowsOf(
      fromPackageUserId(userId),
    );
    return rows.map(toRecord);
  }

  touchPasskey(id: string, counter: number, usedAt: Date): Promise<boolean> {
    return this.passkeyRepo.touch(id, counter, usedAt);
  }

  deletePasskey(id: string, userId: string): Promise<boolean> {
    return this.passkeyRepo.deleteForUser(id, fromPackageUserId(userId));
  }
}
