import { BaseMigration } from '../base-migration/base-migration.js';
import { timestamps } from '../migration-helpers/migration-helpers.js';

export class Migration20210822104619CreateUsersTable extends BaseMigration {
  override async up(): Promise<void> {
    await this.schema
      .createTable('users')
      .addColumn('id', 'bigserial', (col) => col.primaryKey())
      .addColumn('email', 'varchar(255)', (col) => col.notNull())
      .addColumn('password', 'varchar(255)')
      .$call(timestamps)
      .addUniqueConstraint('users_email_key', ['email'])
      .execute();
  }

  override async down(): Promise<void> {
    await this.schema.dropTable('users').execute();
  }
}
