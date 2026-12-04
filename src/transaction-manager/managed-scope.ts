import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * One `createManaged` call: its after-commit queue, run when its transaction (or savepoint)
 * commits and dropped when it rolls back
 */
export interface ManagedScope {
  readonly afterCommit: (() => Promise<void>)[];
}

const scopes = new AsyncLocalStorage<ManagedScope>();

/**
 * Runs `callback` as a new managed scope (innermost wins while it runs)
 */
export const runInManagedScope = <T>(
  scope: ManagedScope,
  callback: () => Promise<T>,
): Promise<T> => scopes.run(scope, callback);

/**
 * The innermost managed scope of the current async context, if any
 */
export const currentManagedScope = (): ManagedScope | undefined =>
  scopes.getStore();
