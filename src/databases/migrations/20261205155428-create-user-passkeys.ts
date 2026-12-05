import { sql } from 'kysely';
import { BaseMigration } from '../base-migration/base-migration.js';
import {
  emptyTextArray,
  foreignKeyIndex,
  timestamps,
} from '../migration-helpers/migration-helpers.js';

/** Users' passkeys (WebAuthn credentials): the public key and the signature counter */
export class Migration20261205155428CreateUserPasskeys extends BaseMigration {
  override async up(): Promise<void> {
    await this.schema
      .createTable('user_passkeys')
      .addColumn('id', 'varchar(255)', (col) => col.primaryKey())
      .addColumn('user_id', 'bigint', (col) => col.notNull())
      .addColumn('user_handle', 'varchar(255)', (col) => col.notNull())
      .addColumn('public_key', 'text', (col) => col.notNull())
      .addColumn('algorithm', 'varchar(10)', (col) => col.notNull())
      .addColumn('counter', 'bigint', (col) => col.notNull().defaultTo(0))
      .addColumn('transports', sql`text[]`, (col) =>
        col.notNull().defaultTo(emptyTextArray),
      )
      .addColumn('last_used_at', 'timestamptz')
      .$call(timestamps)
      .addForeignKeyConstraint(
        'user_passkeys_user_id_users_fk',
        ['user_id'],
        'users',
        ['id'],
        (fk) => fk.onDelete('cascade'),
      )
      .execute();
    await foreignKeyIndex(this.db, 'user_passkeys', 'user_id');
  }

  override async down(): Promise<void> {
    await this.schema.dropTable('user_passkeys').execute();
  }
}
