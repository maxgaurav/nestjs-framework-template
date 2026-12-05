import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  MikroOrmModuleOptions,
  MikroOrmOptionsFactory,
} from '@mikro-orm/nestjs';
import { PostgreSqlDriver } from '@mikro-orm/postgresql';
import { ReflectMetadataProvider } from '@mikro-orm/decorators/legacy';
import { Migrator } from '@mikro-orm/migrations';
import { ClsServiceManager } from 'nestjs-cls';
import { ConnectionNames } from '../../connection-names.js';
import { DefaultConnectionEntities } from '../../entities/default-connection-entities.js';
import type { DatabaseConnectionConfig } from '../../../environment/environment-types.interface.js';
import { LoggingService } from '../../../services/logging/logging.service.js';

/**
 * MikroORM options for the default connection, from `databases.default`
 */
@Injectable()
export class DatabaseConfigService implements MikroOrmOptionsFactory<PostgreSqlDriver> {
  constructor(private readonly configService: ConfigService) {}

  createMikroOrmOptions(): MikroOrmModuleOptions<PostgreSqlDriver> {
    const config = this.configService.getOrThrow<DatabaseConnectionConfig>(
      `databases.${ConnectionNames.DefaultConnection}`,
    );

    return {
      driver: PostgreSqlDriver,
      metadataProvider: ReflectMetadataProvider,
      entities: DefaultConnectionEntities,
      host: config.host,
      port: config.port,
      user: config.user,
      password: config.password,
      dbName: config.dbName,
      pool: config.pool,
      timezone: config.timezone,
      forceUtcTimezone: true,
      // Creating the database is database:create's job, never a side effect of booting
      ensureDatabase: false,
      replicas: config.replicas,
      // Reads outside a transaction go to a replica when there is one
      preferReadReplicas: true,
      // Every use needs a request or transaction context: a missing one fails loudly
      allowGlobalContext: false,
      // RequestContextMiddleware opens the context, reusing one that already exists
      registerRequestContext: false,
      // Migration files are loaded with this import(): written here, it goes through the loader
      // that runs the app (Vitest's, or register-ts under app:command), which maps the `.js`
      // imports of a `.ts` migration
      dynamicImportProvider: (id: string) => import(id),
      extensions: [Migrator],
      // Hand-written migrations (migration:make → edit → migration:run); entities never generate
      // them, so there is no schema snapshot
      migrations: {
        path: config.migrationDirectory,
        pathTs: config.migrationDirectory,
        transactional: true,
        allOrNothing: true,
        snapshot: false,
        snapshotOnMigrate: false,
        silent: true,
      },
      debug: config.debug ? ['query', 'query-params'] : false,
      colors: false,
      logger: this.logger(),
    };
  }

  /**
   * Routes MikroORM's log lines to the application logger
   */
  public logger(): (message: string) => void {
    const logger = new LoggingService(
      this.configService,
      ClsServiceManager.getClsService(),
    );
    return (message) => logger.debug(message, 'DatabaseModule');
  }
}
