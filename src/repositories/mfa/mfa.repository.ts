import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { sql, type ColumnType, type Generated } from 'kysely';
import { BaseRepository } from '../base/base.repository.js';
import { UserTotpSecretEntity } from '../../databases/entities/account/user-totp-secret.entity.js';

/** bigint columns: pg returns them as strings */
type BigIntColumn = ColumnType<string | number, number, number>;

/** The MFA tables, as the statements below read and write them */
interface MfaTables {
  user_totp_secrets: {
    user_id: number;
    secret: string;
    confirmed: boolean;
    pending_secret: string | null;
    last_used_step: BigIntColumn | null;
    created_at: Generated<Date>;
    updated_at: Generated<Date>;
  };
  user_recovery_codes: {
    id: Generated<string>;
    user_id: number;
    hash: string;
  };
  user_mfa_failures: {
    id: Generated<string>;
    user_id: number;
    failed_at: Date;
  };
}

export interface TotpState {
  secret: string;
  confirmed: boolean;
  pendingSecret: string | null;
  lastUsedStep: number | null;
}

/**
 * Users' second factor: the authenticator secret, recovery code hashes and failed attempts.
 *
 * Unlike other repositories, every write here is **one SQL statement, run at once** (not at the
 * scope's flush): `MfaService` relies on them being atomic (a code accepted once, a burst of
 * guesses counted before it is checked). Outside a managed transaction they commit immediately,
 * which is what keeps a refused code's failure recorded when the request then fails.
 */
@Injectable()
export class MfaRepository extends BaseRepository<UserTotpSecretEntity> {
  constructor(em: EntityManager) {
    super(em, UserTotpSecretEntity);
  }

  /** Bound to the context transaction when there is one; the primary otherwise, never a replica */
  private get db() {
    return this.em.getKysely<MfaTables>({ type: 'write' });
  }

  public async totpOf(userId: number): Promise<TotpState | null> {
    const row = await this.db
      .selectFrom('user_totp_secrets')
      .select(['secret', 'confirmed', 'pending_secret', 'last_used_step'])
      .where('user_id', '=', userId)
      .executeTakeFirst();
    return row
      ? {
          secret: row.secret,
          confirmed: row.confirmed,
          pendingSecret: row.pending_secret,
          lastUsedStep:
            row.last_used_step === null ? null : Number(row.last_used_step),
        }
      : null;
  }

  /** Whether the user has a confirmed authenticator */
  public async isEnrolled(userId: number): Promise<boolean> {
    const row = await this.db
      .selectFrom('user_totp_secrets')
      .select('confirmed')
      .where('user_id', '=', userId)
      .executeTakeFirst();
    return row?.confirmed === true;
  }

  /** Upserts the authenticator; the stored last used step never goes down */
  public async saveTotp(userId: number, state: TotpState): Promise<void> {
    await this.db
      .insertInto('user_totp_secrets')
      .values({
        user_id: userId,
        secret: state.secret,
        confirmed: state.confirmed,
        pending_secret: state.pendingSecret,
        last_used_step: state.lastUsedStep,
      })
      .onConflict((oc) =>
        oc.column('user_id').doUpdateSet({
          secret: (eb) => eb.ref('excluded.secret'),
          confirmed: (eb) => eb.ref('excluded.confirmed'),
          pending_secret: (eb) => eb.ref('excluded.pending_secret'),
          // GREATEST ignores nulls: a record read before a concurrent claim cannot reopen its step
          last_used_step: sql<number>`greatest(user_totp_secrets.last_used_step, excluded.last_used_step)`,
          updated_at: sql<Date>`now()`,
        }),
      )
      .execute();
  }

  public async deleteTotp(userId: number): Promise<void> {
    await this.db
      .deleteFrom('user_totp_secrets')
      .where('user_id', '=', userId)
      .execute();
  }

  /** Takes the time step if it is newer than the last one used: true for exactly one caller */
  public async claimTotpStep(userId: number, step: number): Promise<boolean> {
    const result = await this.db
      .updateTable('user_totp_secrets')
      .set({ last_used_step: step, updated_at: sql<Date>`now()` })
      .where('user_id', '=', userId)
      .where((eb) =>
        eb.or([
          eb('last_used_step', 'is', null),
          eb('last_used_step', '<', step),
        ]),
      )
      .executeTakeFirst();
    return result.numUpdatedRows === 1n;
  }

  /** Replaces the user's recovery code hashes in one statement (`[]` removes them) */
  public async replaceRecoveryCodes(
    userId: number,
    hashes: string[],
  ): Promise<void> {
    await sql`
      with removed as (delete from user_recovery_codes where user_id = ${userId})
      insert into user_recovery_codes (user_id, hash)
      select ${userId}, unnest(${hashes}::text[])
    `.execute(this.db);
  }

  /** Removes one recovery code hash: true for exactly one caller */
  public async consumeRecoveryCode(
    userId: number,
    hash: string,
  ): Promise<boolean> {
    const result = await this.db
      .deleteFrom('user_recovery_codes')
      .where('user_id', '=', userId)
      .where('hash', '=', hash)
      .executeTakeFirst();
    return result.numDeletedRows > 0n;
  }

  public async countRecoveryCodes(userId: number): Promise<number> {
    const row = await this.db
      .selectFrom('user_recovery_codes')
      .select((eb) => eb.fn.countAll<string>().as('count'))
      .where('user_id', '=', userId)
      .executeTakeFirstOrThrow();
    return Number(row.count);
  }

  /**
   * Records a failure at `now`, forgets the user's failures older than the window, then counts
   * the ones inside it, this one included
   */
  public async recordFailure(
    userId: number,
    windowMs: number,
    now: number,
  ): Promise<number> {
    await this.db
      .insertInto('user_mfa_failures')
      .values({ user_id: userId, failed_at: new Date(now) })
      .execute();
    await this.db
      .deleteFrom('user_mfa_failures')
      .where('user_id', '=', userId)
      .where('failed_at', '<=', new Date(now - windowMs))
      .execute();
    return this.countFailures(userId, windowMs, now);
  }

  public async countFailures(
    userId: number,
    windowMs: number,
    now: number,
  ): Promise<number> {
    const row = await this.db
      .selectFrom('user_mfa_failures')
      .select((eb) => eb.fn.countAll<string>().as('count'))
      .where('user_id', '=', userId)
      .where('failed_at', '>', new Date(now - windowMs))
      .executeTakeFirstOrThrow();
    return Number(row.count);
  }

  public async clearFailures(userId: number): Promise<void> {
    await this.db
      .deleteFrom('user_mfa_failures')
      .where('user_id', '=', userId)
      .execute();
  }
}
