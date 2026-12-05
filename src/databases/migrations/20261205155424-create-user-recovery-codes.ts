import { BaseMigration } from '../base-migration/base-migration.js';
import {
  foreignKeyIndex,
  timestamps,
} from '../migration-helpers/migration-helpers.js';

/** Hashes of each user's unused MFA recovery codes */
export class Migration20261205155424CreateUserRecoveryCodes extends BaseMigration {
  override async up(): Promise<void> {
    await this.schema
      .createTable('user_recovery_codes')
      .addColumn('id', 'bigserial', (col) => col.primaryKey())
      .addColumn('user_id', 'bigint', (col) => col.notNull())
      .addColumn('hash', 'varchar(255)', (col) => col.notNull())
      .$call(timestamps)
      .addForeignKeyConstraint(
        'user_recovery_codes_user_id_users_fk',
        ['user_id'],
        'users',
        ['id'],
        (fk) => fk.onDelete('cascade'),
      )
      .execute();
    await foreignKeyIndex(this.db, 'user_recovery_codes', 'user_id');
  }

  override async down(): Promise<void> {
    await this.schema.dropTable('user_recovery_codes').execute();
  }
}
