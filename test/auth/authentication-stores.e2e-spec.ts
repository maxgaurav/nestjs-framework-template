import { NestExpressApplication } from '@nestjs/platform-express';
import { basicE2eSetup, managedTransaction } from '../basic-e2e-setup.js';
import { userFactory } from '../factories/user.factory.js';
import { DatabaseMfaStore } from '../../src/auth/stores/database-mfa/database-mfa.store.js';
import { DatabasePasskeyStore } from '../../src/auth/stores/database-passkey/database-passkey.store.js';
import type { PasskeyRecord } from '@nestjs/authentication';
import { TransactionProviderService } from '../../src/transaction-manager/services/transaction-provider/transaction-provider.service.js';

/**
 * What `@nestjs/authentication` needs from our stores beyond reads and writes: the single-step
 * writes that keep a code from working twice and a counter from going back. (Its own contract
 * suite uses random UUIDs as user ids, which our foreign keys to `users` refuse.)
 */
describe('Authentication stores (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    [app] = await basicE2eSetup();
  });

  afterAll(async () => {
    await app.close();
  });

  const mfaStore = () => app.get(DatabaseMfaStore);
  const passkeyStore = () => app.get(DatabasePasskeyStore);

  it('claims a TOTP step once, and never lowers the last used step', () =>
    managedTransaction(app, async () => {
      const id = String((await userFactory(app)).id);
      expect(await mfaStore().claimTotpStep(id, 10)).toBe(false);

      await mfaStore().saveTotp(id, { secret: 'sealed', confirmed: true });
      expect(await mfaStore().getTotp(id)).toEqual({
        secret: 'sealed',
        confirmed: true,
      });
      const results = await Promise.all([
        mfaStore().claimTotpStep(id, 10),
        mfaStore().claimTotpStep(id, 10),
      ]);
      expect(results.filter(Boolean)).toHaveLength(1);
      expect(await mfaStore().claimTotpStep(id, 9)).toBe(false);

      // A record read before the claim must not reopen its step
      await mfaStore().saveTotp(id, {
        secret: 'sealed',
        confirmed: true,
        lastUsedStep: 3,
        pendingSecret: 'next',
      });
      expect(await mfaStore().getTotp(id)).toEqual({
        secret: 'sealed',
        confirmed: true,
        lastUsedStep: 10,
        pendingSecret: 'next',
      });

      await mfaStore().saveTotp(id, null);
      expect(await mfaStore().getTotp(id)).toBeUndefined();
    }));

  it('replaces recovery codes and consumes each once', () =>
    managedTransaction(app, async () => {
      const id = String((await userFactory(app)).id);
      await mfaStore().saveRecoveryCodes(id, ['a', 'b']);
      await mfaStore().saveRecoveryCodes(id, ['c', 'd', 'e']);
      expect(await mfaStore().countRecoveryCodes(id)).toBe(3);
      expect(await mfaStore().consumeRecoveryCode(id, 'a')).toBe(false);

      const results = await Promise.all([
        mfaStore().consumeRecoveryCode(id, 'c'),
        mfaStore().consumeRecoveryCode(id, 'c'),
      ]);
      expect(results.filter(Boolean)).toHaveLength(1);
      expect(await mfaStore().countRecoveryCodes(id)).toBe(2);

      await mfaStore().saveRecoveryCodes(id, []);
      expect(await mfaStore().countRecoveryCodes(id)).toBe(0);
    }));

  it('counts failures inside the window, this one included, and forgets them', () =>
    managedTransaction(app, async () => {
      const id = String((await userFactory(app)).id);
      const window = 60_000;
      const now = Date.now();
      expect(
        await mfaStore().recordMfaFailure(id, window, now - 2 * window),
      ).toBe(1);
      expect(await mfaStore().recordMfaFailure(id, window, now)).toBe(1);
      expect(await mfaStore().recordMfaFailure(id, window, now + 1)).toBe(2);
      expect(await mfaStore().countMfaFailures(id, window, now + 1)).toBe(2);
      await mfaStore().clearMfaFailures(id);
      expect(await mfaStore().countMfaFailures(id, window, now + 1)).toBe(0);
    }));

  it('consumes a passkey challenge once and drops expired ones', () =>
    managedTransaction(app, async () => {
      const user = await userFactory(app);
      const now = Date.now();
      await passkeyStore().savePasskeyChallenge({
        id: 'old-challenge',
        type: 'authentication',
        createdAt: new Date(now - 120_000),
        expiresAt: new Date(now - 60_000),
      });
      await passkeyStore().savePasskeyChallenge({
        id: 'new-challenge',
        type: 'registration',
        userId: String(user.id),
        userHandle: 'handle',
        createdAt: new Date(now),
        expiresAt: new Date(now + 60_000),
      });

      expect(
        await passkeyStore().consumePasskeyChallenge('old-challenge'),
      ).toBeUndefined();
      const results = await Promise.all([
        passkeyStore().consumePasskeyChallenge('new-challenge'),
        passkeyStore().consumePasskeyChallenge('new-challenge'),
      ]);
      expect(results.filter(Boolean)).toEqual([
        {
          id: 'new-challenge',
          type: 'registration',
          userId: String(user.id),
          userHandle: 'handle',
          createdAt: new Date(now),
          expiresAt: new Date(now + 60_000),
        },
      ]);
    }));

  it('moves a passkey counter only forward, and lets a synced passkey stay at 0', () =>
    managedTransaction(app, async () => {
      const user = await userFactory(app);
      const other = await userFactory(app);
      const passkey = (id: string, counter: number): PasskeyRecord => ({
        id,
        userId: String(user.id),
        userHandle: 'handle',
        publicKey: 'spki',
        algorithm: 'ES256',
        counter,
        createdAt: new Date(),
      });
      await passkeyStore().savePasskey(passkey('counted', 5));
      await passkeyStore().savePasskey(passkey('synced', 0));
      // A taken id is refused (in a savepoint: the failed insert aborts its transaction)
      await expect(
        app
          .get(TransactionProviderService)
          .createManaged(() =>
            passkeyStore().savePasskey(passkey('counted', 1)),
          ),
      ).rejects.toThrow(/duplicate key/);

      const usedAt = new Date();
      expect(await passkeyStore().touchPasskey('counted', 5, usedAt)).toBe(
        false,
      );
      expect(await passkeyStore().touchPasskey('counted', 6, usedAt)).toBe(
        true,
      );
      expect(await passkeyStore().touchPasskey('counted', 0, usedAt)).toBe(
        false,
      );
      expect(await passkeyStore().touchPasskey('synced', 0, usedAt)).toBe(true);
      expect(await passkeyStore().getPasskey('counted')).toMatchObject({
        counter: 6,
        lastUsedAt: usedAt,
      });
      expect(
        (await passkeyStore().listUserPasskeys(String(user.id))).map(
          ({ id }) => id,
        ),
      ).toEqual(['counted', 'synced']);

      expect(
        await passkeyStore().deletePasskey('counted', String(other.id)),
      ).toBe(false);
      expect(
        await passkeyStore().deletePasskey('counted', String(user.id)),
      ).toBe(true);
      expect(await passkeyStore().getPasskey('counted')).toBeUndefined();
    }));
});
