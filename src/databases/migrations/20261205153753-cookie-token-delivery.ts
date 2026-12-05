import { sql } from 'kysely';
import { BaseMigration } from '../base-migration/base-migration.js';
import { emptyTextArray } from '../migration-helpers/migration-helpers.js';

/**
 * Cookie mode for SPAs: a client either returns tokens in the response body (`body`) or keeps
 * them in HttpOnly cookies named after its `cookie_slug` (`cookie`), accepting requests only
 * from its `allowed_origins`
 */
export class Migration20261205153753CookieTokenDelivery extends BaseMigration {
  override async up(): Promise<void> {
    await this.schema
      .alterTable('oauth_clients')
      .addColumn('token_delivery', 'varchar(10)', (col) =>
        col.notNull().defaultTo('body'),
      )
      .addColumn('cookie_slug', 'varchar(20)')
      .addColumn('allowed_origins', sql`text[]`, (col) =>
        col.notNull().defaultTo(emptyTextArray),
      )
      .execute();
    await this.schema
      .alterTable('oauth_clients')
      .addUniqueConstraint('oauth_clients_cookie_slug_unique', ['cookie_slug'])
      .execute();
  }

  override async down(): Promise<void> {
    await this.schema
      .alterTable('oauth_clients')
      .dropConstraint('oauth_clients_cookie_slug_unique')
      .execute();
    await this.schema
      .alterTable('oauth_clients')
      .dropColumn('allowed_origins')
      .dropColumn('cookie_slug')
      .dropColumn('token_delivery')
      .execute();
  }
}
