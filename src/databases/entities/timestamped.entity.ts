import type { Opt } from '@mikro-orm/core';
import { Property } from '@mikro-orm/decorators/legacy';

/**
 * `created_at` / `updated_at`: set by the app, defaulted by the database (`now()`)
 */
export abstract class TimestampedEntity {
  @Property({
    type: 'datetime',
    defaultRaw: 'now()',
    onCreate: () => new Date(),
  })
  created_at!: Opt<Date>;

  @Property({
    type: 'datetime',
    defaultRaw: 'now()',
    onCreate: () => new Date(),
    onUpdate: () => new Date(),
  })
  updated_at!: Opt<Date>;
}
