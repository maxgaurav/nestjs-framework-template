import { sql } from 'kysely';
import { BaseMigration } from '../base-migration/base-migration.js';

/** uuid-ossp, for `uuid_generate_v4()` defaults (PostgreSQL) */
export class Migration20210822104600AddUUIDExtension extends BaseMigration {
  override async up(): Promise<void> {
    await sql`create extension if not exists "uuid-ossp"`.execute(this.db);
  }

  override async down(): Promise<void> {
    await sql`drop extension if exists "uuid-ossp"`.execute(this.db);
  }
}
