import { Injectable } from '@nestjs/common';
import { MigratorService } from '../../services/migrator/migrator.service.js';

@Injectable()
export class RunMigrationService {
  constructor(private readonly migrator: MigratorService) {}

  /** Runs every pending migration; returns their names */
  public runMigration(): Promise<string[]> {
    return this.migrator.up();
  }
}
