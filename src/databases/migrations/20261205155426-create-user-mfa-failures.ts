import { BaseMigration } from '../base-migration/base-migration.js';
import { foreignKeyIndex } from '../migration-helpers/migration-helpers.js';

/** Failed MFA codes, counted for the lockout */
export class Migration20261205155426CreateUserMfaFailures extends BaseMigration {
  override async up(): Promise<void> {
    await this.schema
      .createTable('user_mfa_failures')
      .addColumn('id', 'bigserial', (col) => col.primaryKey())
      .addColumn('user_id', 'bigint', (col) => col.notNull())
      .addColumn('failed_at', 'timestamptz', (col) => col.notNull())
      .addForeignKeyConstraint(
        'user_mfa_failures_user_id_users_fk',
        ['user_id'],
        'users',
        ['id'],
        (fk) => fk.onDelete('cascade'),
      )
      .execute();
    await foreignKeyIndex(this.db, 'user_mfa_failures', 'user_id');
  }

  override async down(): Promise<void> {
    await this.schema.dropTable('user_mfa_failures').execute();
  }
}
