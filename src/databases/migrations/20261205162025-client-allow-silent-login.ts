import { BaseMigration } from '../base-migration/base-migration.js';

/** Clients that skip the login form for a browser already signed in to the authorization server */
export class Migration20261205162025ClientAllowSilentLogin extends BaseMigration {
  override async up(): Promise<void> {
    await this.schema
      .alterTable('oauth_clients')
      .addColumn('allow_silent_login', 'boolean', (col) =>
        col.notNull().defaultTo(false),
      )
      .execute();
  }

  override async down(): Promise<void> {
    await this.schema
      .alterTable('oauth_clients')
      .dropColumn('allow_silent_login')
      .execute();
  }
}
