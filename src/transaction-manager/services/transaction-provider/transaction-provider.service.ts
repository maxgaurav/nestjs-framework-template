import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/sequelize';
import type { TransactionOptions } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { Sequelize, Transaction } from 'sequelize';
import { ConnectionNames } from '../../../databases/connection-names.js';
import { sequelizeNamespace } from '../../../helpers/sequelize-namespace/sequelize-namespace.js';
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
  constructor(
    private readonly em: EntityManager,
    // Legacy: Sequelize still serves the repositories until phase 05 of the MikroORM migration
    @InjectConnection(ConnectionNames.DefaultConnection)
    private readonly sequelize: Sequelize,
  ) {}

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
        this.legacySequelizeTransaction(() =>
          runInManagedScope(scope, () => callback(em)),
        ),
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

  /**
   * Legacy: a Sequelize transaction for the same scope, nested in the one cls-hooked holds (a
   * savepoint), so Sequelize queries commit and roll back with the scope. Goes in phase 05.
   */
  private legacySequelizeTransaction<T>(
    callback: () => Promise<T>,
  ): Promise<T> {
    const parent: unknown = sequelizeNamespace.get('transaction');
    return this.sequelize.transaction(
      { transaction: parent instanceof Transaction ? parent : undefined },
      callback,
    );
  }
}
