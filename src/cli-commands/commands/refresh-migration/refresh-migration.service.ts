import { Injectable } from '@nestjs/common';
import { RunMigrationService } from '../run-migration/run-migration.service.js';
import { MigratorFactoryService } from '../../services/migrator-factory/migrator-factory.service.js';

@Injectable()
export class RefreshMigrationService {
  constructor(
    private readonly runMigrationCommand: RunMigrationService,
    private readonly migratorFactory: MigratorFactoryService,
  ) {}

  public async refreshMigrations() {
    const queryInterface = this.migratorFactory
      .connection()
      .getQueryInterface();
    await queryInterface.dropAllTables();
    await queryInterface.dropAllEnums();
    await this.runMigrationCommand.runMigration();
  }
}
