import { Command, CommandRunner } from 'nest-commander';
import { MakeMigrationService } from './make-migration.service.js';

@Command({
  name: 'migration:make',
  arguments: '<name>',
  description: 'Generate a migration stub',
  argsDescription: { name: 'The name of the migration file' },
})
export class MakeMigrationCommand extends CommandRunner {
  constructor(private readonly service: MakeMigrationService) {
    super();
  }

  run([name]: string[]): Promise<void> {
    // commander enforces the required <name>; the guard keeps the type honest
    if (!name) {
      throw new Error('A migration name is required');
    }
    this.service.generateStub(name);
    return Promise.resolve();
  }
}
