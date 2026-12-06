import { Injectable } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { sql, type ColumnType, type Generated } from 'kysely';
import type { PasskeyAlgorithm } from '@nestjs/authentication';
import { UserPasskeyEntity } from '../../databases/entities/account/user-passkey.entity.js';

/** The most unanswered challenges kept: anyone can ask for one */
export const MAX_PENDING_PASSKEY_CHALLENGES = 10_000;

/** bigint columns: pg returns them as strings */
type BigIntColumn = ColumnType<string | number, number, number>;

/**
 * timestamptz columns: MikroORM's connection leaves them as strings (it converts while
 * hydrating entities, which these statements skip)
 */
type DateColumn = ColumnType<string | Date, Date, Date>;

interface PasskeyTables {
  user_passkeys: {
    id: string;
    user_id: BigIntColumn;
    user_handle: string;
    public_key: string;
    algorithm: string;
    counter: BigIntColumn;
    transports: ColumnType<string[], string[], string[]>;
    last_used_at: DateColumn | null;
    created_at: ColumnType<string | Date, Date | undefined, Date>;
    updated_at: Generated<Date>;
  };
  passkey_challenges: {
    id: string;
    type: string;
    user_id: BigIntColumn | null;
    user_handle: string | null;
    created_at: DateColumn;
    expires_at: DateColumn;
  };
}

export interface PasskeyRow {
  id: string;
  userId: number;
  userHandle: string;
  publicKey: string;
  algorithm: PasskeyAlgorithm;
  counter: number;
  transports: string[];
  createdAt: Date;
  lastUsedAt: Date | null;
}

export interface PasskeyChallengeRow {
  id: string;
  type: 'registration' | 'authentication';
  userId: number | null;
  userHandle: string | null;
  createdAt: Date;
  expiresAt: Date;
}

/**
 * Users' passkeys and the WebAuthn challenges in flight. The writes `PasskeyService` relies on
 * are single statements run at once (a challenge consumed once, a counter that only goes up),
 * like `MfaRepository`'s.
 */
@Injectable()
export class PasskeyRepository {
  constructor(private readonly em: EntityManager) {}

  private get db() {
    return this.em.getKysely<PasskeyTables>({ type: 'write' });
  }

  /** A passkey by id; MikroORM's NotFoundError (a 404) when there is none */
  public findPasskeyOrFail(id: string): Promise<UserPasskeyEntity> {
    return this.em.findOneOrFail(UserPasskeyEntity, id);
  }

  /** The user's passkeys, oldest first */
  public listForUser(userId: number) {
    return this.em.find(
      UserPasskeyEntity,
      { user: userId },
      { orderBy: { created_at: 'asc' } },
    );
  }

  /** Saves a challenge, then drops expired ones and the oldest past the cap */
  public async saveChallenge(challenge: PasskeyChallengeRow): Promise<void> {
    await this.db
      .insertInto('passkey_challenges')
      .values({
        id: challenge.id,
        type: challenge.type,
        user_id: challenge.userId,
        user_handle: challenge.userHandle,
        created_at: challenge.createdAt,
        expires_at: challenge.expiresAt,
      })
      .execute();
    await this.db
      .deleteFrom('passkey_challenges')
      .where('expires_at', '<=', challenge.createdAt)
      .execute();
    await sql`
      delete from passkey_challenges where id in (
        select id from passkey_challenges
        order by expires_at desc offset ${MAX_PENDING_PASSKEY_CHALLENGES}
      )
    `.execute(this.db);
  }

  /** Removes and returns the challenge: exactly one caller gets it */
  public async consumeChallenge(
    id: string,
  ): Promise<PasskeyChallengeRow | null> {
    const row = await this.db
      .deleteFrom('passkey_challenges')
      .where('id', '=', id)
      .returningAll()
      .executeTakeFirst();
    return row
      ? {
          id: row.id,
          type: row.type as PasskeyChallengeRow['type'],
          userId: row.user_id === null ? null : Number(row.user_id),
          userHandle: row.user_handle,
          createdAt: new Date(row.created_at),
          expiresAt: new Date(row.expires_at),
        }
      : null;
  }

  /** Inserts a passkey; fails when its id is taken */
  public async insertPasskey(passkey: PasskeyRow): Promise<void> {
    await this.db
      .insertInto('user_passkeys')
      .values({
        id: passkey.id,
        user_id: passkey.userId,
        user_handle: passkey.userHandle,
        public_key: passkey.publicKey,
        algorithm: passkey.algorithm,
        counter: passkey.counter,
        transports: passkey.transports,
        last_used_at: passkey.lastUsedAt,
        created_at: passkey.createdAt,
      })
      .execute();
  }

  public async passkeyRow(id: string): Promise<PasskeyRow | null> {
    const rows = await this.rows((qb) => qb.where('id', '=', id));
    return rows[0] ?? null;
  }

  public passkeyRowsOf(userId: number): Promise<PasskeyRow[]> {
    return this.rows((qb) =>
      qb.where('user_id', '=', userId).orderBy('created_at', 'asc'),
    );
  }

  /**
   * Records a sign-in when the counter went up, or stays 0 on both sides (a synced passkey):
   * of two concurrent sign-ins the lower counter loses
   */
  public async touch(id: string, counter: number, usedAt: Date) {
    const result = await this.db
      .updateTable('user_passkeys')
      .set({ counter, last_used_at: usedAt, updated_at: sql<Date>`now()` })
      .where('id', '=', id)
      .where((eb) =>
        counter === 0 ? eb('counter', '=', 0) : eb('counter', '<', counter),
      )
      .executeTakeFirst();
    return result.numUpdatedRows === 1n;
  }

  /** Deletes the passkey if it is this user's */
  public async deleteForUser(id: string, userId: number): Promise<boolean> {
    const result = await this.db
      .deleteFrom('user_passkeys')
      .where('id', '=', id)
      .where('user_id', '=', userId)
      .executeTakeFirst();
    return result.numDeletedRows > 0n;
  }

  private async rows(
    filter: (
      qb: ReturnType<PasskeyRepository['selectPasskeys']>,
    ) => ReturnType<PasskeyRepository['selectPasskeys']>,
  ): Promise<PasskeyRow[]> {
    const rows = await filter(this.selectPasskeys()).execute();
    return rows.map((row) => ({
      id: row.id,
      userId: Number(row.user_id),
      userHandle: row.user_handle,
      publicKey: row.public_key,
      algorithm: row.algorithm as PasskeyAlgorithm,
      counter: Number(row.counter),
      transports: row.transports,
      createdAt: new Date(row.created_at),
      lastUsedAt: row.last_used_at === null ? null : new Date(row.last_used_at),
    }));
  }

  private selectPasskeys() {
    return this.db.selectFrom('user_passkeys').selectAll();
  }
}
