import { Command, CommandRunner } from 'nest-commander';
import { DatabaseAdminService } from '../../services/database-admin/database-admin.service.js';

@Command({
  name: 'database:create',
  description:
    'Create the database (through the postgres maintenance database)',
})
export class CreateDatabaseCommand extends CommandRunner {
  constructor(private readonly databases: DatabaseAdminService) {
    super();
  }

  async run(): Promise<void> {
    await this.databases.create();
  }
}
