import { Command, CommandRunner } from 'nest-commander';
import { DatabaseAdminService } from '../../services/database-admin/database-admin.service.js';

@Command({ name: 'database:drop', description: 'Drop the database' })
export class DropDatabaseCommand extends CommandRunner {
  constructor(private readonly databases: DatabaseAdminService) {
    super();
  }

  async run(): Promise<void> {
    await this.databases.drop();
  }
}
