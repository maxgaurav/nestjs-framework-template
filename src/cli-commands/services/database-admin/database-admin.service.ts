import { Injectable, Logger } from '@nestjs/common';
import { MikroORM } from '@mikro-orm/postgresql';
import { DatabaseConfigService } from '../../../databases/services/database-config/database-config.service.js';

/**
 * Creates and drops the application database. Both statements run on the `postgres` maintenance
 * database (MikroORM's schema generator), so they work when the target does not exist yet and
 * never hold a connection to the database being dropped.
 */
@Injectable()
export class DatabaseAdminService {
  constructor(
    private readonly options: DatabaseConfigService,
    private readonly logger: Logger,
  ) {}

  /**
   * Creates the database unless it exists
   *
   * @returns whether it was created
   */
  public create(): Promise<boolean> {
    return this.withOrm(async (orm, name) => {
      const created = await orm.schema.ensureDatabase();
      this.logger.log(
        created
          ? `Database ${name} created`
          : `Database ${name} already exists`,
        'Database',
      );
      return created;
    });
  }

  /**
   * Drops the database if it exists. Fails while other sessions are connected to it.
   */
  public drop(): Promise<void> {
    return this.withOrm(async (orm, name) => {
      await orm.schema.dropDatabase(name);
      this.logger.log(`Database ${name} dropped`, 'Database');
    });
  }

  private async withOrm<T>(
    action: (orm: MikroORM, name: string) => Promise<T>,
  ): Promise<T> {
    const options = this.options.createMikroOrmOptions();
    const orm = await MikroORM.init({
      ...options,
      // One short-lived administrative connection: no replicas, no context rules
      replicas: [],
      preferReadReplicas: false,
      allowGlobalContext: true,
      pool: { min: 0, max: 1 },
    });
    try {
      return await action(orm, String(options.dbName));
    } finally {
      await orm.close(true);
    }
  }
}
