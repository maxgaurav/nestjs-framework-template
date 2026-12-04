import { BigIntType } from '@mikro-orm/core';
import { PrimaryKey } from '@mikro-orm/decorators/legacy';
import { TimestampedEntity } from './timestamped.entity.js';

/**
 * An entity with a numeric, auto-incremented `bigint` id
 */
export abstract class BaseEntity extends TimestampedEntity {
  @PrimaryKey({ type: new BigIntType('number') })
  id!: number;
}
