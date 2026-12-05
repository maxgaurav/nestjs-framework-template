import { BaseMigration } from '../base-migration/base-migration.js';
import { foreignKeyIndex } from '../migration-helpers/migration-helpers.js';

/** WebAuthn challenges handed to browsers and not answered yet; each is used once */
export class Migration20261205155430CreatePasskeyChallenges extends BaseMigration {
  override async up(): Promise<void> {
    await this.schema
      .createTable('passkey_challenges')
      .addColumn('id', 'varchar(255)', (col) => col.primaryKey())
      .addColumn('type', 'varchar(20)', (col) => col.notNull())
      .addColumn('user_id', 'bigint')
      .addColumn('user_handle', 'varchar(255)')
      .addColumn('created_at', 'timestamptz', (col) => col.notNull())
      .addColumn('expires_at', 'timestamptz', (col) => col.notNull())
      .addForeignKeyConstraint(
        'passkey_challenges_user_id_users_fk',
        ['user_id'],
        'users',
        ['id'],
        (fk) => fk.onDelete('cascade'),
      )
      .execute();
    await foreignKeyIndex(this.db, 'passkey_challenges', 'user_id');
    await this.schema
      .createIndex('passkey_challenges_expires_at')
      .on('passkey_challenges')
      .column('expires_at')
      .execute();
  }

  override async down(): Promise<void> {
    await this.schema.dropTable('passkey_challenges').execute();
  }
}
