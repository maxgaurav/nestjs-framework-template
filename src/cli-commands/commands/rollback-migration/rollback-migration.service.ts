import { Injectable } from '@nestjs/common';
import { MigratorService } from '../../services/migrator/migrator.service.js';

@Injectable()
export class RollbackMigrationService {
  constructor(private readonly migrator: MigratorService) {}

  /**
   * Rolls back the last migration, or the last `till` migrations
   */
  public rollbackMigration(till = 1): Promise<string[]> {
    return this.migrator.down(till);
  }
}
