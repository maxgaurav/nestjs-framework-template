import { sql } from 'kysely';
import type { CreateTableBuilder } from 'kysely';
import { BaseMigration } from '../base-migration/base-migration.js';

/** `created_at` / `updated_at`, defaulted by the database */
const timestamps = <T extends string, C extends string>(
  table: CreateTableBuilder<T, C>,
) =>
  table
    .addColumn('created_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn('updated_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    );

const emptyTextArray = sql`'{}'::text[]`;

/**
 * Users and the OAuth server: clients, access and refresh tokens, authorization codes
 * (PostgreSQL: uuid-ossp ids, text[] columns)
 */
export class Migration20261205000000InitialSchema extends BaseMigration {
  override async up(): Promise<void> {
    await sql`create extension if not exists "uuid-ossp"`.execute(this.db);

    await this.schema
      .createTable('users')
      .addColumn('id', 'bigserial', (col) => col.primaryKey())
      .addColumn('email', 'varchar(255)', (col) => col.notNull())
      .addColumn('password', 'varchar(255)')
      .$call(timestamps)
      .addUniqueConstraint('users_email_key', ['email'])
      .execute();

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
    await this.index('oauth_access_tokens', 'client_id');
    await this.index('oauth_access_tokens', 'user_id');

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
    await this.index('oauth_refresh_tokens', 'access_token_id');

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
    await this.index('oauth_authorization_challenges', 'user_id');
    await this.index('oauth_authorization_challenges', 'client_id');
  }

  override async down(): Promise<void> {
    for (const table of [
      'oauth_authorization_challenges',
      'oauth_refresh_tokens',
      'oauth_access_tokens',
      'oauth_clients',
      'users',
    ]) {
      await this.schema.dropTable(table).execute();
    }
  }

  /** `<table>_<column>` index on a foreign key column */
  private index(table: string, column: string) {
    return this.schema
      .createIndex(`${table}_${column}`)
      .on(table)
      .column(column)
      .execute();
  }
}
