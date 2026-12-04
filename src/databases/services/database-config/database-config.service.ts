import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  MikroOrmModuleOptions,
  MikroOrmOptionsFactory,
} from '@mikro-orm/nestjs';
import { PostgreSqlDriver } from '@mikro-orm/postgresql';
import { ReflectMetadataProvider } from '@mikro-orm/decorators/legacy';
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
      // Until phase 03 of the MikroORM migration registers the first entities
      discovery: { warnWhenNoEntities: DefaultConnectionEntities.length > 0 },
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
