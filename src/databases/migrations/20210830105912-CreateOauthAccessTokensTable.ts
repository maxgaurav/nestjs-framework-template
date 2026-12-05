import { sql } from 'kysely';
import { BaseMigration } from '../base-migration/base-migration.js';
import {
  emptyTextArray,
  foreignKeyIndex,
  timestamps,
} from '../migration-helpers/migration-helpers.js';

export class Migration20210830105912CreateOauthAccessTokensTable extends BaseMigration {
  override async up(): Promise<void> {
    await this.schema
      .createTable('oauth_access_tokens')
      .addColumn('id', 'varchar(100)', (col) => col.primaryKey())
      .addColumn('expires_at', 'timestamptz')
      .addColumn('client_id', 'uuid', (col) => col.notNull())
      .addColumn('user_id', 'bigint')
      .$call(timestamps)
      .addColumn('scopes', sql`text[]`, (col) =>
        col.notNull().defaultTo(emptyTextArray),
      )
      .addForeignKeyConstraint(
        'oauth_access_tokens_client_id_oauth_clients_fk',
        ['client_id'],
        'oauth_clients',
        ['id'],
        (fk) => fk.onDelete('cascade'),
      )
      .addForeignKeyConstraint(
        'oauth_access_tokens_user_id_users_fk',
        ['user_id'],
        'users',
        ['id'],
        (fk) => fk.onDelete('cascade'),
      )
      .execute();
    await foreignKeyIndex(this.db, 'oauth_access_tokens', 'client_id');
    await foreignKeyIndex(this.db, 'oauth_access_tokens', 'user_id');
  }

  override async down(): Promise<void> {
    await this.schema.dropTable('oauth_access_tokens').execute();
  }
}
