import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  SequelizeModuleOptions,
  SequelizeOptionsFactory,
} from '@nestjs/sequelize';
import { ConnectionNames } from '../../connection-names.js';
import { DefaultConnectionModels } from '../../model-bootstrap/default-connection-models.js';
import { LoggingService } from '../../../services/logging/logging.service.js';
import { ClsServiceManager } from 'nestjs-cls';
import type { DatabaseConnectionConfig } from '../../../environment/environment-types.interface.js';

/**
 * Sequelize options for a connection, from the same config MikroORM reads.
 * Legacy: the Sequelize connection goes in phase 09 of the MikroORM migration.
 */
export const sequelizeOptionsFor = (
  name: string,
  config: DatabaseConnectionConfig,
): SequelizeModuleOptions => ({
  dialect: 'postgres',
  name,
  host: config.host,
  port: config.port,
  username: config.user,
  password: config.password,
  database: config.dbName,
  pool: config.pool,
  timezone: config.timezone,
  replication:
    config.replicas.length > 0
      ? {
          write: {
            host: config.host,
            port: config.port,
            username: config.user,
            password: config.password,
            database: config.dbName,
          },
          read: config.replicas.map((replica) => ({
            host: replica.host,
            port: replica.port,
            username: replica.user,
            password: replica.password,
            database: replica.dbName,
          })),
        }
      : false,
});

@Injectable()
export class SequelizeConfigService implements SequelizeOptionsFactory {
  constructor(private configService: ConfigService) {}

  createSequelizeOptions(connectionName?: string): SequelizeModuleOptions {
    const name = connectionName || ConnectionNames.DefaultConnection;
    const config = this.configService.getOrThrow<DatabaseConnectionConfig>(
      `databases.${name}`,
    );

    return {
      ...sequelizeOptionsFor(name, config),
      ...(config.debug
        ? { logging: this.logger(), logQueryParameters: true, benchmark: true }
        : { logging: false }),
      // Models are registered explicitly: sequelize-typescript's path glob loads files with
      // require(), which cannot load ES modules
      models: DefaultConnectionModels as never,
    };
  }

  /**
   * Returns logger function
   */
  public logger(): (sql: string, timing: number | undefined) => void {
    const logger = new LoggingService(
      this.configService,
      ClsServiceManager.getClsService(),
    );
    return (sql, timing) =>
      logger.debug(`Executed ${sql} Elapsed time: ${timing}`, 'DatabaseModule');
  }
}
