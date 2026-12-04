import { Logger } from '@nestjs/common';
import { Command, CommandRunner } from 'nest-commander';
import { MigrationCheckService } from './migration-check.service.js';

@Command({
  name: 'migration:check',
  description:
    'Fail when the migrated database does not match the entities, printing the missing SQL',
})
export class MigrationCheckCommand extends CommandRunner {
  constructor(
    private readonly service: MigrationCheckService,
    private readonly logger: Logger,
  ) {
    super();
  }

  async run(): Promise<void> {
    const sql = await this.service.pendingSchemaChanges();
    if (sql) {
      throw new Error(
        `The database does not match the entities. A migration is missing for:\n\n${sql}`,
      );
    }
    this.logger.log('The database matches the entities', 'Migration');
  }
}
