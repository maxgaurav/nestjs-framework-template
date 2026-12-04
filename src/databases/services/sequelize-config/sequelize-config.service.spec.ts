import { ConfigService } from '@nestjs/config';
import { SequelizeConfigService } from './sequelize-config.service.js';
import type { DatabaseConnectionConfig } from '../../../environment/environment-types.interface.js';

describe('SequelizeConfigService', () => {
  const base: DatabaseConnectionConfig = {
    host: 'primary',
    port: 5432,
    user: 'app',
    password: 'secret',
    dbName: 'app',
    pool: { min: 1, max: 2 },
    timezone: '+00:00',
    debug: false,
    replicas: [],
    migrationDirectory: 'migrations',
    migrationSourceDirectory: 'src/migrations',
  };
  const serviceFor = (config: DatabaseConnectionConfig) =>
    new SequelizeConfigService({
      getOrThrow: () => config,
    } as unknown as ConfigService);

  it('connects to the primary only when there are no replicas', () => {
    expect(serviceFor(base).createSequelizeOptions()).toEqual(
      expect.objectContaining({
        dialect: 'postgres',
        host: 'primary',
        username: 'app',
        database: 'app',
        replication: false,
        logging: false,
      }),
    );
  });

  it('writes to the primary and reads from the replicas', () => {
    const options = serviceFor({
      ...base,
      replicas: [{ ...base, host: 'replica', port: 6432 }],
    }).createSequelizeOptions();

    expect(options.replication).toEqual({
      write: expect.objectContaining({ host: 'primary', port: 5432 }),
      read: [expect.objectContaining({ host: 'replica', port: 6432 })],
    });
  });

  it('logs queries when debug is on', () => {
    const options = serviceFor({
      ...base,
      debug: true,
    }).createSequelizeOptions();
    expect(typeof options.logging).toBe('function');
  });
});
