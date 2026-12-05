import { sql } from 'kysely';
import type { CreateTableBuilder, Kysely } from 'kysely';
import type { MigrationDatabase } from '../base-migration/base-migration.js';

/** `created_at` / `updated_at`, defaulted by the database */
export const timestamps = <T extends string, C extends string>(
  table: CreateTableBuilder<T, C>,
) =>
  table
    .addColumn('created_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn('updated_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    );

/** Default of a `text[]` column */
export const emptyTextArray = sql`'{}'::text[]`;

/** `<table>_<column>` index on a foreign key column */
export const foreignKeyIndex = (
  db: Kysely<MigrationDatabase>,
  table: string,
  column: string,
) =>
  db.schema
    .createIndex(`${table}_${column}`)
    .on(table)
    .column(column)
    .execute();
