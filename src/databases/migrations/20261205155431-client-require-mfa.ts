import { BaseMigration } from '../base-migration/base-migration.js';

/** Clients that only accept users who passed a second factor */
export class Migration20261205155431ClientRequireMfa extends BaseMigration {
  override async up(): Promise<void> {
    await this.schema
      .alterTable('oauth_clients')
      .addColumn('require_mfa', 'boolean', (col) =>
        col.notNull().defaultTo(false),
      )
      .execute();
  }

  override async down(): Promise<void> {
    await this.schema
      .alterTable('oauth_clients')
      .dropColumn('require_mfa')
      .execute();
  }
}
