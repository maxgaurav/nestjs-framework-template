import type { ChangeSet, EntityKey } from '@mikro-orm/core';

/** Set on every write by TimestampedEntity; not a change worth an event */
const BOOKKEEPING = new Set(['updated_at']);

/**
 * The properties a flush wrote for this entity (all of them for an insert), without timestamps
 */
export const changedFields = <T extends object>(
  changeSet: ChangeSet<T> | undefined,
): EntityKey<T>[] =>
  Object.keys(changeSet?.payload ?? {}).filter(
    (field) => !BOOKKEEPING.has(field),
  ) as EntityKey<T>[];

/**
 * Whether the flush moved `field` to `value` from something else: a transition, such as a status
 * that became `verified`. An insert with that value counts; rewriting the same value does not.
 */
export const changedTo = <T extends object, K extends EntityKey<T>>(
  changeSet: ChangeSet<T> | undefined,
  field: K,
  value: T[K],
): boolean => {
  if (!changeSet || !(field in changeSet.payload)) {
    return false;
  }
  const written = (changeSet.payload as Record<string, unknown>)[field];
  const before = (
    changeSet.originalEntity as Record<string, unknown> | undefined
  )?.[field];
  return written === value && before !== value;
};
