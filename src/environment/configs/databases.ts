import { ConnectionNames } from '../../databases/connection-names.js';
import {
  DatabaseConfig,
  DatabaseConnectionConfig,
  DatabaseServerConfig,
} from '../environment-types.interface.js';
import { requiredEnv } from '../helpers/required-env.js';
import { join } from 'node:path';

const DEFAULT_PORT = 5432;

export const databaseConfig = (): DatabaseConfig => {
  const primary: DatabaseServerConfig = {
    host: requiredEnv('DB_HOST'),
    port: portOf(process.env['DB_PORT']),
    user: requiredEnv('DB_USERNAME'),
    password: process.env['DB_PASSWORD'] ?? '',
    dbName: requiredEnv('DB_NAME'),
  };

  return {
    databases: {
      [ConnectionNames.DefaultConnection]: {
        ...primary,
        pool: {
          min: 1,
          max: process.env['DB_POOL_CONNECTION_LIMIT']
            ? Number(process.env['DB_POOL_CONNECTION_LIMIT'])
            : 2,
        },
        timezone: process.env['DB_TIMEZONE'] || '+00:00',
        debug: process.env['DB_DEBUG'] === 'true',
        replicas: readReplicas(primary),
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
      } satisfies DatabaseConnectionConfig,
    },
  };
};

const portOf = (value: string | undefined): number => {
  if (!value) {
    return DEFAULT_PORT;
  }
  const port = Number(value);
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error(`Invalid database port: ${value}`);
  }
  return port;
};

const READ_SERVER_KEY =
  /^DB_READ_(HOST|NAME|USERNAME|PASSWORD|PORT)_SERVER_([1-9]\d*)$/;

/**
 * Read replicas from `DB_READ_<FIELD>_SERVER_<n>` when `DB_USE_READ_WRITE_CLUSTER=true`.
 * A replica needs its host; any other field it leaves out is the primary's.
 */
function readReplicas(primary: DatabaseServerConfig): DatabaseServerConfig[] {
  if (process.env['DB_USE_READ_WRITE_CLUSTER'] !== 'true') {
    return [];
  }

  const replicas = new Map<number, Partial<DatabaseServerConfig>>();
  for (const [key, value] of Object.entries(process.env)) {
    const match = READ_SERVER_KEY.exec(key);
    if (!match?.[1] || !match[2] || value === undefined) {
      continue;
    }
    const index = Number(match[2]);
    const replica = replicas.get(index) ?? {};
    switch (match[1]) {
      case 'HOST':
        replica.host = value;
        break;
      case 'PORT':
        replica.port = portOf(value);
        break;
      case 'NAME':
        replica.dbName = value;
        break;
      case 'USERNAME':
        replica.user = value;
        break;
      case 'PASSWORD':
        replica.password = value;
        break;
    }
    replicas.set(index, replica);
  }

  if (replicas.size === 0) {
    throw new Error(
      'DB_USE_READ_WRITE_CLUSTER=true needs at least one DB_READ_HOST_SERVER_<n>',
    );
  }

  return [...replicas.entries()]
    .sort(([a], [b]) => a - b)
    .map(([index, replica]) => {
      if (!replica.host) {
        throw new Error(`DB_READ_HOST_SERVER_${index} is missing`);
      }
      return { ...primary, ...replica, host: replica.host };
    });
}
