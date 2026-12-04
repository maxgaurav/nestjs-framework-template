import type {
  EntityClass,
  EntityData,
  FilterQuery,
  FindOneOptions,
  FindOptions,
  Primary,
  RequiredEntityData,
} from '@mikro-orm/core';
import type { EntityManager, QueryBuilder } from '@mikro-orm/postgresql';
import {
  type Page,
  type PageRequest,
  pageWindow,
  toPage,
} from '../../databases/query/pagination.js';

/**
 * Persistence for one entity on the context EntityManager (the request's, or the managed
 * transaction's). Changes are written when the managed scope flushes: repositories change
 * entities, they do not save them.
 */
export abstract class BaseRepository<T extends object> {
  protected constructor(
    protected readonly em: EntityManager,
    protected readonly entity: EntityClass<T>,
  ) {}

  /**
   * The entity with this primary key; MikroORM's NotFoundError (a 404) when there is none
   */
  public findOrFail<P extends string = never>(
    id: Primary<T>,
    options?: FindOneOptions<T, P>,
  ) {
    return this.em.findOneOrFail(this.entity, id as FilterQuery<T>, options);
  }

  /**
   * The entity with this primary key, or null
   */
  public find<P extends string = never>(
    id: Primary<T>,
    options?: FindOneOptions<T, P>,
  ) {
    return this.em.findOne(this.entity, id as FilterQuery<T>, options);
  }

  public findOneBy<P extends string = never>(
    where: FilterQuery<T>,
    options?: FindOneOptions<T, P>,
  ) {
    return this.em.findOne(this.entity, where, options);
  }

  public findBy<P extends string = never>(
    where: FilterQuery<T>,
    options?: FindOptions<T, P>,
  ) {
    return this.em.find(this.entity, where, options);
  }

  /**
   * One page of the matching entities and the total count (`findAndCount`). Give an `orderBy`:
   * without one the page contents are not stable.
   */
  public async paginate<P extends string = never>(
    where: FilterQuery<T>,
    request: PageRequest,
    options: Omit<FindOptions<T, P>, 'limit' | 'offset'> = {},
  ) {
    const [items, total] = await this.em.findAndCount(this.entity, where, {
      ...options,
      ...pageWindow(request),
    });
    return toPage(items, total, request);
  }

  /**
   * Whether a row matches, reading only its primary key
   */
  public async exists(where: FilterQuery<T>): Promise<boolean> {
    const primaryKeys = this.em.getMetadata(this.entity).primaryKeys;
    const found = await this.em.findOne(this.entity, where, {
      fields: primaryKeys as never,
    });
    return found !== null;
  }

  /**
   * A new managed entity, inserted when the scope flushes
   */
  public create(data: RequiredEntityData<T>): T {
    return this.em.create(this.entity, data);
  }

  /**
   * Changes an entity's properties; written when the scope flushes
   */
  public assign(entity: T, data: EntityData<T>): T {
    return this.em.assign(entity, data as never);
  }

  /**
   * Deletes the entity when the scope flushes
   */
  public remove(entity: T): void {
    this.em.remove(entity);
  }

  /**
   * Writes pending changes now. Only to read a database-generated value early or to handle a
   * constraint error where it happens; the managed scope flushes otherwise.
   */
  public flush(): Promise<void> {
    return this.em.flush();
  }
}

/**
 * One page of a QueryBuilder search, for queries `find` cannot express (joins, raw conditions)
 */
export const paginateQuery = async <T extends object>(
  qb: QueryBuilder<T>,
  request: PageRequest,
): Promise<Page<T>> => {
  const { limit, offset } = pageWindow(request);
  const [items, total] = await qb
    .limit(limit)
    .offset(offset)
    .getResultAndCount();
  return toPage(items as T[], total, request);
};
