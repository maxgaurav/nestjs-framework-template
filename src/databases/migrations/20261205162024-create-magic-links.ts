import { BaseMigration } from '../base-migration/base-migration.js';
import { foreignKeyIndex } from '../migration-helpers/migration-helpers.js';

/** Sign-in links sent by email from the authorization page; each is used once */
export class Migration20261205162024CreateMagicLinks extends BaseMigration {
  override async up(): Promise<void> {
    await this.schema
      .createTable('magic_links')
      .addColumn('id', 'uuid', (col) => col.primaryKey())
      .addColumn('token_hash', 'varchar(128)', (col) => col.notNull())
      .addColumn('user_id', 'bigint', (col) => col.notNull())
      .addColumn('created_at', 'timestamptz', (col) => col.notNull())
      .addColumn('expires_at', 'timestamptz', (col) => col.notNull())
      .addForeignKeyConstraint(
        'magic_links_user_id_users_fk',
        ['user_id'],
        'users',
        ['id'],
        (fk) => fk.onDelete('cascade'),
      )
      .execute();
    await foreignKeyIndex(this.db, 'magic_links', 'user_id');
    await this.schema
      .createIndex('magic_links_expires_at')
      .on('magic_links')
      .column('expires_at')
      .execute();
  }

  override async down(): Promise<void> {
    await this.schema.dropTable('magic_links').execute();
  }
}
