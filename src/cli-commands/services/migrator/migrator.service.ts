import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MikroORM, RequestContext } from '@mikro-orm/core';
import type { EntityManager } from '@mikro-orm/postgresql';
import { readdirSync } from 'node:fs';
import { ConnectionNames } from '../../../databases/connection-names.js';
import type { DatabaseConnectionConfig } from '../../../environment/environment-types.interface.js';

/**
 * The migration names in `directory`, from `src` (`.ts`) or a build (`.js`), in run order.
 * A name is the file name without its extension, as the migrator records it.
 */
export const listMigrationFiles = (directory: string): string[] =>
  [
    ...new Set(
      readdirSync(directory)
        .filter((file) => /\.(ts|js)$/.test(file) && !file.endsWith('.d.ts'))
        .map((file) => file.replace(/\.(ts|js)$/, '')),
    ),
  ].sort((a, b) => a.localeCompare(b));

/**
 * Runs the hand-written migrations with MikroORM's migrator (recorded in `mikro_orm_migrations`).
 * Each run uses its own forked context: the CLI has no request context.
 */
@Injectable()
export class MigratorService {
  constructor(
    private readonly orm: MikroORM,
    private readonly config: ConfigService,
    private readonly logger: Logger,
  ) {}

  /** Runs every pending migration in one transaction; returns their names */
  public async up(): Promise<string[]> {
    const ran = await this.inContext(() => this.orm.migrator.up());
    ran.forEach(({ name }) => this.logger.log(`Migrated ${name}`, 'Migrator'));
    return ran.map(({ name }) => name);
  }

  /** Rolls back the last `steps` migrations, newest first; returns their names */
  public async down(steps = 1): Promise<string[]> {
    const reverted: string[] = [];
    for (let step = 0; step < steps; step++) {
      const [last] = await this.inContext(() => this.orm.migrator.down());
      if (!last) {
        break;
      }
      this.logger.log(`Reverted ${last.name}`, 'Migrator');
      reverted.push(last.name);
    }
    return reverted;
  }

  /** Every migration name recorded as executed, including ones whose file is gone */
  public async executedNames(): Promise<string[]> {
    const rows = await this.inContext(() => this.orm.migrator.getExecuted());
    return rows.map(({ name }) => name);
  }

  /** The migration names on disk */
  public fileNames(): string[] {
    return listMigrationFiles(this.connectionConfig().migrationDirectory);
  }

  /**
   * Drops every table of the current schema (the migrations table included), for
   * migration:refresh. Kysely's introspection keeps it portable; `cascade` takes dependent
   * foreign keys and views along.
   */
  public async dropAllTables(): Promise<void> {
    await this.inContext(async (em) => {
      const db = em.getKysely();
      for (const table of await db.introspection.getTables()) {
        if (table.isView) {
          continue;
        }
        await db.schema.dropTable(table.name).ifExists().cascade().execute();
        this.logger.log(`Dropped ${table.name}`, 'Migrator');
      }
    });
  }

  private async inContext<T>(
    callback: (em: EntityManager) => Promise<T>,
  ): Promise<T> {
    await this.assertDatabaseExists();
    const em = this.orm.em.fork() as EntityManager;
    return RequestContext.create(em, () => callback(em));
  }

  /**
   * MikroORM's migrator creates a missing database on first use. Creating it is database:create's
   * job: a read-only migration:status, or a mistyped DB_NAME, must not create one.
   */
  private async assertDatabaseExists(): Promise<void> {
    try {
      await this.orm.em.getConnection().execute('select 1');
    } catch (error) {
      const name = this.connectionConfig().dbName;
      throw new Error(
        `Cannot reach database "${name}" (${(error as Error).message}). Create it with database:create.`,
        { cause: error },
      );
    }
  }

  private connectionConfig(): DatabaseConnectionConfig {
    return this.config.getOrThrow<
      Record<ConnectionNames, DatabaseConnectionConfig>
    >('databases')[ConnectionNames.DefaultConnection];
  }
}
