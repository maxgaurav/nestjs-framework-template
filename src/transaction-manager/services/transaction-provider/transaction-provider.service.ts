import { Injectable } from '@nestjs/common';
import type { TransactionOptions } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import {
  currentManagedScope,
  ManagedScope,
  runInManagedScope,
} from '../../managed-scope.js';

/**
 * Managed transactions: one scope per `createManaged` call, a savepoint when nested.
 */
@Injectable()
export class TransactionProviderService {
  constructor(private readonly em: EntityManager) {}

  /**
   * Runs `callback` in a transaction on the context EntityManager, or a savepoint when one is
   * already open. Changes are flushed when the callback resolves, then the scope commits and its
   * after-commit callbacks run. A rejection rolls the scope back and drops its callbacks.
   */
  public async createManaged<T>(
    callback: (em: EntityManager) => Promise<T>,
    options?: TransactionOptions,
  ): Promise<T> {
    // A savepoint shares the parent's pending changes: flushed inside it, they would be lost if
    // it rolled back while the parent believes them saved. Write them in the parent first, so a
    // savepoint only ever holds its own changes.
    const current = this.em.getContext(false);
    if (current.isInTransaction()) {
      await current.flush();
    }

    const scope: ManagedScope = { afterCommit: [] };
    const result = await this.em.transactional(
      (em) =>
        runInManagedScope(scope, async () => {
          const value = await callback(em);
          // Flush inside the scope: subscribers that queue after-commit work during the flush
          // must queue it on this scope (em.transactional would flush after leaving it)
          await em.flush();
          return value;
        }),
      options,
    );

    for (const afterCommit of scope.afterCommit) {
      await afterCommit();
    }
    return result;
  }

  /**
   * The innermost managed scope of the current async context, if any
   */
  public currentScope(): ManagedScope | undefined {
    return currentManagedScope();
  }
}
