import { BaseMigration } from '../base-migration/base-migration.js';
import {
  foreignKeyIndex,
  timestamps,
} from '../migration-helpers/migration-helpers.js';

export class Migration20210830113202CreateOauthRefreshTokensTable extends BaseMigration {
  override async up(): Promise<void> {
    await this.schema
      .createTable('oauth_refresh_tokens')
      .addColumn('id', 'varchar(100)', (col) => col.primaryKey())
      .addColumn('expires_at', 'timestamptz')
      .addColumn('access_token_id', 'varchar(100)', (col) => col.notNull())
      .$call(timestamps)
      .addForeignKeyConstraint(
        'oauth_refresh_tokens_access_token_id_oauth_access_tokens_fk',
        ['access_token_id'],
        'oauth_access_tokens',
        ['id'],
        (fk) => fk.onDelete('cascade'),
      )
      .execute();
    await foreignKeyIndex(this.db, 'oauth_refresh_tokens', 'access_token_id');
  }

  override async down(): Promise<void> {
    await this.schema.dropTable('oauth_refresh_tokens').execute();
  }
}
