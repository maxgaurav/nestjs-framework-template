import { sql } from 'kysely';
import { BaseMigration } from '../base-migration/base-migration.js';
import {
  emptyTextArray,
  timestamps,
} from '../migration-helpers/migration-helpers.js';

export class Migration20210830105446CreateOauthClientsTable extends BaseMigration {
  override async up(): Promise<void> {
    await this.schema
      .createTable('oauth_clients')
      .addColumn('id', 'uuid', (col) =>
        col.primaryKey().defaultTo(sql`uuid_generate_v4()`),
      )
      .addColumn('name', 'varchar(255)', (col) => col.notNull())
      // SHA-512 hex of the secret; null for public clients
      .addColumn('secret', 'varchar(128)')
      .addColumn('is_revoked', 'boolean', (col) =>
        col.notNull().defaultTo(false),
      )
      .addColumn('grant_type', 'varchar(255)', (col) => col.notNull())
      .$call(timestamps)
      .addColumn('redirect_uris', sql`text[]`, (col) =>
        col.notNull().defaultTo(emptyTextArray),
      )
      .addColumn('is_public', 'boolean', (col) =>
        col.notNull().defaultTo(false),
      )
      .addColumn('scopes', sql`text[]`, (col) =>
        col.notNull().defaultTo(emptyTextArray),
      )
      .execute();
  }

  override async down(): Promise<void> {
    await this.schema.dropTable('oauth_clients').execute();
  }
}
