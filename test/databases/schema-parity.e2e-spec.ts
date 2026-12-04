import { existsSync } from 'node:fs';
import { MikroORM } from '@mikro-orm/postgresql';
import { Sequelize } from 'sequelize';
import { resolveEnvFilePath } from '../../src/helpers/utils/check-env-file.js';
import { databaseConfig } from '../../src/environment/configs/databases.js';
import { ConnectionNames } from '../../src/databases/connection-names.js';
import { DatabaseConfigService } from '../../src/databases/services/database-config/database-config.service.js';
import { sequelizeOptionsFor } from '../../src/databases/services/sequelize-config/sequelize-config.service.js';
import { buildMigrator } from '../../src/cli-commands/services/migrator-factory/migrator-factory.service.js';
import type { ConfigService } from '@nestjs/config';

/**
 * The entities map exactly the schema the migrations create: a fresh database migrated with the
 * existing migrations needs no schema change to match them (MikroORM's update diff is empty).
 */
describe('Entity and migration schema parity (e2e)', () => {
  // The app loads its env file through ConfigModule; this spec builds its connections itself
  const envFile = resolveEnvFilePath();
  if (existsSync(envFile)) {
    process.loadEnvFile(envFile);
  }

  const config = {
    ...databaseConfig().databases[ConnectionNames.DefaultConnection],
    dbName: `schema_parity_${process.pid}`,
    replicas: [],
    debug: false,
  };
  let orm: MikroORM;

  beforeAll(async () => {
    const options = new DatabaseConfigService({
      getOrThrow: () => config,
    } as unknown as ConfigService).createMikroOrmOptions();
    orm = await MikroORM.init({ ...options, allowGlobalContext: true });
    // Created through the maintenance database
    await orm.schema.ensureDatabase();

    const sequelize = new Sequelize({
      ...sequelizeOptionsFor(ConnectionNames.DefaultConnection, config),
      logging: false,
    });
    try {
      await buildMigrator(sequelize, config.migrationDirectory).up();
    } finally {
      await sequelize.close();
    }
  });

  afterAll(async () => {
    await orm?.schema.dropDatabase(config.dbName);
    await orm?.close(true);
  });

  it('needs no schema change after the migrations', async () => {
    const diff = await orm.schema.getUpdateSchemaSQL({
      wrap: false,
      safe: false,
      dropTables: false,
    });

    expect(diff.trim()).toEqual('');
  });
});
