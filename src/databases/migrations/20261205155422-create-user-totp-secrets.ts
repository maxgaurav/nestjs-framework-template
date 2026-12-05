import { BaseMigration } from '../base-migration/base-migration.js';
import { timestamps } from '../migration-helpers/migration-helpers.js';

/** Each user's authenticator app (TOTP): the encrypted secret, one row per user */
export class Migration20261205155422CreateUserTotpSecrets extends BaseMigration {
  override async up(): Promise<void> {
    await this.schema
      .createTable('user_totp_secrets')
      .addColumn('user_id', 'bigint', (col) => col.primaryKey())
      .addColumn('secret', 'text', (col) => col.notNull())
      .addColumn('confirmed', 'boolean', (col) =>
        col.notNull().defaultTo(false),
      )
      .addColumn('pending_secret', 'text')
      .addColumn('last_used_step', 'bigint')
      .$call(timestamps)
      .addForeignKeyConstraint(
        'user_totp_secrets_user_id_users_fk',
        ['user_id'],
        'users',
        ['id'],
        // The key is the user's id, so it follows the user's (MikroORM's default for a primary key)
        (fk) => fk.onDelete('cascade').onUpdate('cascade'),
      )
      .execute();
  }

  override async down(): Promise<void> {
    await this.schema.dropTable('user_totp_secrets').execute();
  }
}
