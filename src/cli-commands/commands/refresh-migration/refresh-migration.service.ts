import { Injectable } from '@nestjs/common';
import { MigratorService } from '../../services/migrator/migrator.service.js';

@Injectable()
export class RefreshMigrationService {
  constructor(private readonly migrator: MigratorService) {}

  /** Drops every table, then runs every migration */
  public async refreshMigrations(): Promise<string[]> {
    await this.migrator.dropAllTables();
    return this.migrator.up();
  }
}
