import { ConnectionNames } from '../../databases/connection-names.js';
import {
  DatabaseConfig,
  DatabaseConnectionConfig,
} from '../environment-types.interface.js';
import { ReplicationOptions } from 'sequelize';
import { join } from 'node:path';

export const databaseConfig = () => {
  const config: DatabaseConfig = {
    databases: {} as never,
  };

  config.databases[ConnectionNames.DefaultConnection] = {
    dialect: 'postgres',
    name: ConnectionNames.DefaultConnection,
    host: process.env['DB_HOST'],
    username: process.env['DB_USERNAME'],
    password: process.env['DB_PASSWORD'],
    database: process.env['DB_NAME'],
    port: process.env['DB_PORT'] ? parseFloat(process.env['DB_PORT']) : 5432,
    pool: {
      max: process.env['DB_POOL_CONNECTION_LIMIT']
        ? parseFloat(process.env['DB_POOL_CONNECTION_LIMIT'])
        : 2,
      min: 1,
    },
    timezone: process.env['DB_TIMEZONE']
      ? process.env['DB_TIMEZONE']
      : '+00:00',
    logging: process.env['DB_DEBUG'] === 'true',
    benchmark: process.env['DB_DEBUG'] === 'true',
    replication: readWriteClusterSettings(),
    // Models are registered explicitly from DefaultConnectionModels (DatabaseConfigService);
    // sequelize-typescript's path glob loads files with require(), which cannot load ESM.
    // Migrations next to the running code: src/ under vitest and app:command, dist/ for the built app
    migrationDirectory: join(
      import.meta.dirname,
      '..',
      '..',
      'databases',
      'migrations',
    ),
    // migration:make always writes TypeScript sources
    migrationSourceDirectory: join(
      process.cwd(),
      'src',
      'databases',
      'migrations',
    ),
  } satisfies DatabaseConnectionConfig;
  return config;
};

interface ReadServerSetting {
  host?: string | undefined;
  port?: string | number | undefined;
  username?: string | undefined;
  password?: string | undefined;
  database?: string | undefined;
}

function setReadServerConfigValues(
  key: string,
  readServerConfig: ReadServerSetting,
) {
  if (key.includes('_HOST_')) {
    readServerConfig.host = process.env[key];
  }

  if (key.includes('_PORT_')) {
    readServerConfig.port = Number(process.env[key]);
  }

  if (key.includes('_NAME_')) {
    readServerConfig.database = process.env[key];
  }

  if (key.includes('_USERNAME_')) {
    readServerConfig.username = process.env[key];
  }

  if (key.includes('_PASSWORD_')) {
    readServerConfig.password = process.env[key];
  }
}

function readWriteClusterSettings(): ReplicationOptions | false {
  if (process.env['DB_USE_READ_WRITE_CLUSTER'] !== 'true') {
    return false;
  }

  const readServerMappings: Map<number, ReadServerSetting> = new Map();

  const readServerKeyCheck = new RegExp(
    /DB_READ_(HOST|NAME|USERNAME|PASSWORD|PORT)_SERVER_([1-9](\d+)?)/,
  );

  for (const key of Object.keys(process.env)) {
    if (!readServerKeyCheck.test(key)) {
      continue;
    }

    const index = Number(key.split('_SERVER_')[1]);
    const readServerConfig: ReadServerSetting = readServerMappings.get(
      index,
    ) || {
      host: undefined,
      database: undefined,
      username: undefined,
      password: undefined,
      port: 3306,
    };

    setReadServerConfigValues(key, readServerConfig);
    readServerMappings.set(index, readServerConfig);
  }

  if (readServerMappings.size === 0) {
    throw new Error('Minimum of 1 read server mapping is required');
  }

  return {
    write: {
      host: process.env['DB_HOST'],
      username: process.env['DB_USERNAME'],
      password: process.env['DB_PASSWORD'],
      database: process.env['DB_NAME'],
      port: process.env['DB_PORT'] ? parseFloat(process.env['DB_PORT']) : 3306,
    },
    read: Array.from(readServerMappings.values()),
  };
}
