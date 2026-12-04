import { raw } from '@mikro-orm/core';

/**
 * A condition-only key (MikroORM raw fragment) to spread into a `where` object, for `em.find` and
 * QueryBuilder `where` alike
 */
export type RawCondition = Record<symbol, never[]>;

/**
 * A correlated `EXISTS` condition for a `where` object:
 *
 * ```ts
 * em.find(UserEntity, {
 *   ...whereExists(
 *     (user) => `oauth_access_tokens t where t.user_id = ${user}.id and t.expires_at > ?`,
 *     [new Date()],
 *   ),
 * });
 * ```
 *
 * `from` receives the alias of the queried table and returns what follows `select 1 from`. Values
 * go in `params` (`?` placeholders), never into the SQL string. Prefer `$some` / `$none` on a
 * relation; use this for conditions a relation filter cannot express, and on hot queries.
 */
export const whereExists = (
  from: (alias: string) => string,
  params: unknown[] = [],
): RawCondition => ({
  [raw((alias: string) => `exists (select 1 from ${from(alias)})`, params)]: [],
});

/**
 * The `NOT EXISTS` counterpart of {@link whereExists}
 */
export const whereNotExists = (
  from: (alias: string) => string,
  params: unknown[] = [],
): RawCondition => ({
  [raw((alias: string) => `not exists (select 1 from ${from(alias)})`, params)]:
    [],
});
