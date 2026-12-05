import { sql } from 'kysely';
import { BaseMigration } from '../base-migration/base-migration.js';
import {
  emptyTextArray,
  foreignKeyIndex,
  timestamps,
} from '../migration-helpers/migration-helpers.js';

/** Authorization codes: the PKCE challenge, redirect URI and scopes they were issued for */
export class Migration20230915021215CreateOauthChallenges extends BaseMigration {
  override async up(): Promise<void> {
    await this.schema
      .createTable('oauth_authorization_challenges')
      .addColumn('id', 'uuid', (col) =>
        col.primaryKey().defaultTo(sql`uuid_generate_v4()`),
      )
      .addColumn('user_id', 'bigint', (col) => col.notNull())
      .addColumn('client_id', 'uuid', (col) => col.notNull())
      .addColumn('challenge', 'text', (col) => col.notNull())
      .addColumn('algorithm', 'varchar(255)', (col) => col.notNull())
      .$call(timestamps)
      .addColumn('redirect_uri', 'text', (col) => col.notNull().defaultTo(''))
      .addColumn('expires_at', 'timestamptz')
      .addColumn('scopes', sql`text[]`, (col) =>
        col.notNull().defaultTo(emptyTextArray),
      )
      .addForeignKeyConstraint(
        'oauth_authorization_challenges_user_id_users_fk',
        ['user_id'],
        'users',
        ['id'],
        (fk) => fk.onDelete('cascade'),
      )
      .addForeignKeyConstraint(
        'oauth_authorization_challenges_client_id_oauth_clients_fk',
        ['client_id'],
        'oauth_clients',
        ['id'],
        (fk) => fk.onDelete('cascade'),
      )
      .execute();
    await foreignKeyIndex(this.db, 'oauth_authorization_challenges', 'user_id');
    await foreignKeyIndex(
      this.db,
      'oauth_authorization_challenges',
      'client_id',
    );
  }

  override async down(): Promise<void> {
    await this.schema.dropTable('oauth_authorization_challenges').execute();
  }
}
