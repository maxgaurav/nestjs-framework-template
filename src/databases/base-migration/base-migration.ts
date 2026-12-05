import { Migration } from '@mikro-orm/migrations';
import type { Kysely, SchemaModule } from 'kysely';

/** Tables are untyped in migrations: they describe the schema at that point in history */
export type MigrationDatabase = Record<string, Record<string, unknown>>;

/**
 * Base class of every migration in `src/databases/migrations/`.
 *
 * - Write steps with Kysely's schema builder, `this.schema` (portable across the SQL databases
 *   MikroORM supports), and data changes with `this.db`.
 * - For what the builder cannot express, run raw SQL with ``sql`...`.execute(this.db)``
 *   (`sql` from `kysely`; interpolated values are bound parameters).
 * - Every step runs in this migration's transaction, in the order written; a failure rolls the
 *   whole run back. Do not use `addSql()`: its queries run after `up()` / `down()` returns, out of
 *   order with the builder.
 */
export abstract class BaseMigration extends Migration {
  /** Kysely on this migration's transaction */
  protected get db(): Kysely<MigrationDatabase> {
    return this.getEntityManager().getKysely<MigrationDatabase>();
  }

  /** Kysely's schema builder on this migration's transaction */
  protected get schema(): SchemaModule {
    return this.db.schema;
  }

  abstract override up(): Promise<void>;

  abstract override down(): Promise<void>;
}
