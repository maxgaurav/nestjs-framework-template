import { Injectable } from '@nestjs/common';
import { MikroORM, RequestContext } from '@mikro-orm/core';

/**
 * Compares the migrated database with the entities
 */
@Injectable()
export class MigrationCheckService {
  constructor(private readonly orm: MikroORM) {}

  /**
   * The SQL that would make the database match the entities; empty when they match. Tables no
   * entity maps (`SequelizeMeta`, a dropped entity's table) are not reported.
   */
  public pendingSchemaChanges(): Promise<string> {
    return RequestContext.create(this.orm.em.fork(), async () =>
      (
        await this.orm.schema.getUpdateSchemaSQL({
          wrap: false,
          safe: false,
          dropTables: false,
        })
      ).trim(),
    );
  }
}
