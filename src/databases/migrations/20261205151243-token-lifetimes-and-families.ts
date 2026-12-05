import { sql } from 'kysely';
import { BaseMigration } from '../base-migration/base-migration.js';

/** 30 days, the default access and refresh token lifetime of a client */
const THIRTY_DAYS = 30 * 24 * 60 * 60;

/**
 * Per-client token lifetimes (seconds; NULL = never expires) and refresh-token families: every
 * pair issued by one sign-in shares a family, rotated refresh tokens are kept (with their
 * successor) so reuse can be detected, and access tokens are revoked instead of deleted
 */
export class Migration20261205151243TokenLifetimesAndFamilies extends BaseMigration {
  override async up(): Promise<void> {
    await this.schema
      .alterTable('oauth_clients')
      .addColumn('access_ttl', 'integer', (col) => col.defaultTo(THIRTY_DAYS))
      .addColumn('refresh_ttl', 'integer', (col) => col.defaultTo(THIRTY_DAYS))
      .execute();

    await this.schema
      .alterTable('oauth_access_tokens')
      .addColumn('family_id', 'uuid')
      .addColumn('revoked_at', 'timestamptz')
      .execute();
    // Existing tokens: each pair is a family of its own
    await sql`update oauth_access_tokens set family_id = uuid_generate_v4()`.execute(
      this.db,
    );
    await this.schema
      .alterTable('oauth_access_tokens')
      .alterColumn('family_id', (col) => col.setNotNull())
      .execute();
    await this.schema
      .createIndex('oauth_access_tokens_family_id')
      .on('oauth_access_tokens')
      .column('family_id')
      .execute();

    await this.schema
      .alterTable('oauth_refresh_tokens')
      .addColumn('rotated_at', 'timestamptz')
      .addColumn('successor_id', 'varchar(100)')
      .execute();
    await this.schema
      .alterTable('oauth_refresh_tokens')
      .addForeignKeyConstraint(
        'oauth_refresh_tokens_successor_id_oauth_refresh_tokens_fk',
        ['successor_id'],
        'oauth_refresh_tokens',
        ['id'],
        (fk) => fk.onDelete('set null'),
      )
      .execute();
    await this.schema
      .createIndex('oauth_refresh_tokens_successor_id')
      .on('oauth_refresh_tokens')
      .column('successor_id')
      .execute();
  }

  override async down(): Promise<void> {
    await this.schema
      .alterTable('oauth_refresh_tokens')
      .dropConstraint(
        'oauth_refresh_tokens_successor_id_oauth_refresh_tokens_fk',
      )
      .execute();
    await this.schema.dropIndex('oauth_refresh_tokens_successor_id').execute();
    await this.schema
      .alterTable('oauth_refresh_tokens')
      .dropColumn('successor_id')
      .dropColumn('rotated_at')
      .execute();

    await this.schema.dropIndex('oauth_access_tokens_family_id').execute();
    await this.schema
      .alterTable('oauth_access_tokens')
      .dropColumn('revoked_at')
      .dropColumn('family_id')
      .execute();

    await this.schema
      .alterTable('oauth_clients')
      .dropColumn('refresh_ttl')
      .dropColumn('access_ttl')
      .execute();
  }
}
