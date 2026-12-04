import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Options, QueryInterface, Sequelize } from 'sequelize';
import { SequelizeStorage, Umzug } from 'umzug';
import { ConnectionNames } from '../../../databases/connection-names.js';
import { DatabaseConnectionConfig } from '../../../environment/environment-types.interface.js';

type MigrationStep = (
  queryInterface: QueryInterface,
  sequelize: typeof Sequelize,
) => Promise<unknown>;

interface MigrationModule {
  default?: { up: MigrationStep; down?: MigrationStep };
  up?: MigrationStep;
  down?: MigrationStep;
}

export interface MigrationFile {
  /** Name stored in SequelizeMeta; always the `.ts` source name */
  name: string;
  path: string;
}

/**
 * Lists the migrations in `directory`, from `src` (`.ts`) or a build (`.js`).
 *
 * SequelizeMeta records the `.ts` source name. Compiled `.js` files are reported
 * under that same name, so a build does not see every migration as pending.
 */
export const listMigrationFiles = (directory: string): MigrationFile[] =>
  readdirSync(directory)
    .filter((file) => /\.(ts|js)$/.test(file) && !file.endsWith('.d.ts'))
    .map((file) => ({
      name: file.replace(/\.js$/, '.ts'),
      path: join(directory, file),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

const loadMigration = async (
  path: string,
): Promise<{ up: MigrationStep; down?: MigrationStep }> => {
  const migration = (await import(pathToFileURL(path).href)) as MigrationModule;
  const steps = migration.default ?? migration;
  if (!steps.up) {
    throw new Error(`Migration ${path} does not export an up step`);
  }
  return { up: steps.up, down: steps.down };
};

/**
 * Options for the migrator's own Sequelize instance: the primary only (migrations never go to a
 * replica), no models, a small pool
 */
export const migrationConnectionOptions = (
  config: DatabaseConnectionConfig,
): Options => ({
  dialect: 'postgres',
  host: config.host,
  port: config.port,
  username: config.user,
  password: config.password,
  database: config.dbName,
  timezone: config.timezone,
  pool: { min: 0, max: 2 },
  logging: false,
});

/**
 * An umzug migrator over the migrations in `directory`, recorded in `SequelizeMeta`.
 * Migrations are ES modules: `export default { up, down }`.
 */
export const buildMigrator = (
  sequelize: Sequelize,
  directory: string,
  logger?: Pick<Console, 'info' | 'warn' | 'error' | 'debug'>,
): Umzug<QueryInterface> =>
  new Umzug({
    migrations: listMigrationFiles(directory).map(({ name, path }) => ({
      name,
      path,
      up: async ({ context }) =>
        (await loadMigration(path)).up(context, Sequelize),
      down: async ({ context }) => {
        const { down } = await loadMigration(path);
        if (!down) {
          throw new Error(`Migration ${name} has no down step`);
        }
        return down(context, Sequelize);
      },
    })),
    context: sequelize.getQueryInterface(),
    storage: new SequelizeStorage({ sequelize }),
    logger,
  });

/**
 * Builds the umzug migrator shared by the migration commands, on a Sequelize instance of its own:
 * migrations are the only Sequelize code in the app (decision 9 of the MikroORM migration).
 */
@Injectable()
export class MigratorFactoryService implements OnModuleDestroy {
  private sequelize: Sequelize | undefined;

  constructor(
    private readonly logger: Logger,
    private readonly config: ConfigService,
  ) {}

  /**
   * The migrator's connection, opened on first use and closed with the application
   */
  public connection(): Sequelize {
    this.sequelize ??= this.openConnection();
    return this.sequelize;
  }

  public create(
    connectionName: ConnectionNames = ConnectionNames.DefaultConnection,
  ): Umzug<QueryInterface> {
    return buildMigrator(
      this.connection(),
      this.connectionConfig(connectionName).migrationDirectory,
      {
        info: (message: unknown) => this.logger.log(message, 'Migrator'),
        warn: (message: unknown) => this.logger.warn(message, 'Migrator'),
        error: (message: unknown) => this.logger.error(message, 'Migrator'),
        debug: (message: unknown) => this.logger.debug(message, 'Migrator'),
      },
    );
  }

  /**
   * Every migration name recorded in SequelizeMeta, including ones whose file no longer exists
   * (umzug's executed() leaves those out)
   */
  public executedNames(): Promise<string[]> {
    return new SequelizeStorage({ sequelize: this.connection() }).executed();
  }

  public async onModuleDestroy(): Promise<void> {
    await this.sequelize?.close();
    this.sequelize = undefined;
  }

  private openConnection(): Sequelize {
    const config = this.connectionConfig(ConnectionNames.DefaultConnection);
    return new Sequelize({
      ...migrationConnectionOptions(config),
      ...(config.debug
        ? {
            logging: (sql: string) => this.logger.debug(sql, 'Migrator'),
            logQueryParameters: true,
          }
        : {}),
    });
  }

  private connectionConfig(
    connectionName: ConnectionNames,
  ): DatabaseConnectionConfig {
    return this.config.getOrThrow<
      Record<ConnectionNames, DatabaseConnectionConfig>
    >('databases')[connectionName];
  }
}
