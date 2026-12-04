import { Logger, Module } from '@nestjs/common';
import { EnvironmentModule } from '../environment/environment.module.js';
import { DatabaseConfigService } from '../databases/services/database-config/database-config.service.js';
import { DatabaseAdminService } from './services/database-admin/database-admin.service.js';
import { CreateDatabaseCommand } from './commands/create-database/create-database.command.js';
import { DropDatabaseCommand } from './commands/drop-database/drop-database.command.js';

/**
 * database:create and database:drop run without booting the app: the app connects to the
 * database at boot, which fails before it exists and keeps a session open that DROP DATABASE
 * refuses.
 */
@Module({
  imports: [EnvironmentModule],
  providers: [
    Logger,
    DatabaseConfigService,
    DatabaseAdminService,
    CreateDatabaseCommand,
    DropDatabaseCommand,
  ],
})
export class DatabaseCommandsModule {}

/** Command names served by DatabaseCommandsModule */
export const DATABASE_COMMANDS: readonly string[] = [
  'database:create',
  'database:drop',
];
